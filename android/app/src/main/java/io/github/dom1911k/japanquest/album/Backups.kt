package io.github.dom1911k.japanquest.album

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.MediaStore
import io.github.dom1911k.japanquest.guard.DataTransfer
import io.github.dom1911k.japanquest.guard.DayClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** When a backup is due and which old ones go. Pure, so it can be unit-tested. */
object BackupPlan {
    const val KEEP = 7
    const val OPEN_GAP_MS = 20 * 3_600_000L

    /** On app open: when 20 hours or more have passed since the last backup. */
    fun dueOnOpen(lastAt: Long, now: Long): Boolean = lastAt <= 0 || now - lastAt >= OPEN_GAP_MS

    /** From the evening alarm: once per guard day (the day starts at 04:00). */
    fun dueTonight(lastAt: Long, now: Long, zone: ZoneId): Boolean =
        lastAt <= 0 || DayClock.dayKey(lastAt, zone) != DayClock.dayKey(now, zone)

    data class File(val id: Long, val name: String, val at: Long)

    /** Everything but the newest [keep], by time and then name. */
    fun toDelete(files: List<File>, keep: Int = KEEP): List<File> =
        files.sortedWith(compareByDescending<File> { it.at }.thenByDescending { it.name }).drop(keep)

    fun fileName(now: Long, zone: ZoneId, prefix: String = DAILY): String =
        prefix + DateTimeFormatter.ofPattern("yyyy-MM-dd-HHmm").withZone(zone).format(Instant.ofEpochMilli(now)) + ".json"

    /** The daily backups: rotated, the newest [KEEP] kept. */
    const val DAILY = "japan-quest-"
    /** Round 6: written once before the album update. Listed with the others, never rotated away. */
    const val PRE_PHOTOS = "pre-photos-"
    /** Round 7: the full backup before the to-do rhythms were updated. Never rotated either. */
    const val PRE_RHYTHMS = "pre-rhythms-"
    /** Every backup file the app lists. */
    val PREFIXES = listOf(DAILY, PRE_PHOTOS, PRE_RHYTHMS)
}

/**
 * The automatic daily backup: the full JSON export (web tables and the guard's part) written to
 * Documents/Japan Quest/Backups, so it outlives the app. The last 7 are kept. Photos are not in
 * it (camera originals are in the gallery; the zip export carries everything).
 *
 * The web tables live in the WebView, which the evening alarm can't reach, so the app leaves a
 * snapshot of them here whenever it goes to the background.
 */
object Backups {
    const val FOLDER = "Documents/Japan Quest/Backups/"
    private val lock = Any()

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("backup", Context.MODE_PRIVATE)
    private fun snapshotFile(ctx: Context) = File(ctx.filesDir, "backup/web.json")
    private val collection: Uri get() = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)

    fun lastAt(ctx: Context): Long = prefs(ctx).getLong("lastAt", 0)
    fun lastName(ctx: Context): String? = prefs(ctx).getString("lastName", null)
    fun lastError(ctx: Context): String? = prefs(ctx).getString("lastError", null)

    /** Keeps the web tables' latest state for the evening alarm. */
    fun saveSnapshot(ctx: Context, web: String) = synchronized(lock) {
        JSONObject(web) // only valid JSON replaces the last good snapshot
        val f = snapshotFile(ctx).also { it.parentFile?.mkdirs() }
        val tmp = File(f.parentFile, "web.json.tmp")
        tmp.writeText(web)
        tmp.renameTo(f)
    }

    /** From the evening alarm: backs up the last snapshot if today has no backup yet. */
    fun runTonight(ctx: Context) {
        val now = System.currentTimeMillis()
        if (!BackupPlan.dueTonight(lastAt(ctx), now, ZoneId.systemDefault())) return
        val web = synchronized(lock) { snapshotFile(ctx).takeIf { it.exists() }?.readText() } ?: return
        runCatching { write(ctx, web, now) }
    }

    /** Writes a backup now from the given web tables (JSON of the export's `web` part). */
    fun write(ctx: Context, web: String, now: Long = System.currentTimeMillis(), prefix: String = BackupPlan.DAILY): String = synchronized(lock) {
        try {
            val version = runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName }.getOrNull()
            val doc = JSONObject()
                .put("app", "japan-quest")
                .put("format", 1)
                .put("exportedAt", now)
                .put("appVersion", version)
                .put("automatic", true)
                .put("web", JSONObject(web))
                .put("native", DataTransfer.nativeJson(ctx))
            val name = BackupPlan.fileName(now, ZoneId.systemDefault(), prefix)
            val cr = ctx.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                put(MediaStore.MediaColumns.RELATIVE_PATH, FOLDER)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = cr.insert(collection, values) ?: error("Documents didn't take the backup")
            try {
                cr.openOutputStream(uri)?.use { it.write(doc.toString().toByteArray()) } ?: error("Can't write the backup")
                cr.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                runCatching { cr.delete(uri, null, null) }
                throw e
            }
            prefs(ctx).edit().putLong("lastAt", now).putString("lastName", name).remove("lastError").apply()
            rotate(ctx)
            name
        } catch (e: Exception) {
            prefs(ctx).edit().putString("lastError", e.message ?: e.javaClass.simpleName).apply()
            throw e
        }
    }

    /** The backups this install wrote (after a reinstall, older ones are only reachable with the file picker). */
    fun list(ctx: Context): List<Pair<BackupPlan.File, Long>> {
        val out = mutableListOf<Pair<BackupPlan.File, Long>>()
        val projection = arrayOf(MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.DATE_MODIFIED, MediaStore.MediaColumns.SIZE)
        ctx.contentResolver.query(collection, projection, "${MediaStore.MediaColumns.RELATIVE_PATH}=?", arrayOf(FOLDER), null)?.use { c ->
            while (c.moveToNext()) {
                val name = c.getString(1) ?: continue
                if (BackupPlan.PREFIXES.none { name.startsWith(it) } || !name.endsWith(".json")) continue
                out += BackupPlan.File(c.getLong(0), name, c.getLong(2) * 1000) to c.getLong(3)
            }
        }
        return out.sortedByDescending { it.first.at }
    }

    fun uriOf(id: Long): Uri = ContentUris.withAppendedId(collection, id)

    private fun rotate(ctx: Context) {
        val daily = list(ctx).map { it.first }.filter { it.name.startsWith(BackupPlan.DAILY) }
        for (f in BackupPlan.toDelete(daily)) runCatching { ctx.contentResolver.delete(uriOf(f.id), null, null) }
    }

    fun json(ctx: Context): JSONObject {
        val files = JSONArray()
        runCatching { list(ctx) }.getOrDefault(emptyList()).forEach { (f, size) ->
            files.put(JSONObject().put("name", f.name).put("uri", uriOf(f.id).toString()).put("at", f.at).put("bytes", size))
        }
        return JSONObject()
            .put("lastAt", lastAt(ctx))
            .put("lastName", lastName(ctx))
            .put("lastError", lastError(ctx))
            .put("folder", FOLDER.trimEnd('/'))
            .put("files", files)
    }
}
