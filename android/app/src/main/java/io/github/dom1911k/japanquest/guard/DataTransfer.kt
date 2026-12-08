package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** Export and import of all app data: the web data comes in as JSON, the guard's is added here. */
object DataTransfer {
    private const val PHOTOS = "photos"

    /** The guard's part of an export: its settings and state (as stored) and its log. */
    fun nativeJson(ctx: Context): JSONObject {
        val prefs = JSONObject()
        for ((k, v) in GuardPrefs(ctx).dump()) {
            prefs.put(k, if (v is Set<*>) JSONArray(v.map { it.toString() }.sorted()) else v)
        }
        return JSONObject()
            .put("prefs", prefs)
            .put("log", JSONArray(GuardLog.all(ctx)))
    }

    /**
     * Brings back the guard's part of an export. Rules go through the 24-hour rule like any other
     * change (an old export can't be used to skip the wait), and a lock refuses the looser part.
     * A running lock in the export extends this one. Unlock state is not restored.
     * The log is merged.
     */
    fun importNative(ctx: Context, data: JSONObject): JSONObject {
        val p = data.optJSONObject("prefs") ?: JSONObject()
        fun set(key: String): Set<String>? = p.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }
        fun int(key: String): Int? = if (p.has(key)) p.optInt(key) else null
        val installed = Apps.launchable(ctx).map { it.pkg }.toSet()
        // While the rules are locked, only the stricter part of an import applies.
        val v = Changes.request(ctx, lenient = true) { t ->
            t.copy(
                // An import only adds to the blocklist (apps from another phone that aren't installed here are skipped).
                blocked = t.blocked + (set("blocked_packages")?.intersect(installed) ?: emptySet()),
                meditation = set("meditation_packages") ?: t.meditation,
                domains = set("allowed_domains") ?: t.domains,
                eveningStartMin = int("evening_start_min") ?: t.eveningStartMin,
                windowMinutes = int("window_minutes") ?: t.windowMinutes,
                latestStartMin = int("window_latest_start_min") ?: t.latestStartMin,
                sitThresholdMin = int("sit_threshold_min") ?: t.sitThresholdMin,
                profile = p.optString("profile").takeIf { it.isNotEmpty() } ?: t.profile,
            )
        }
        // A lock that's still running comes back (it can only extend this phone's lock).
        p.optLong("lock_until").takeIf { it > 0 }?.let { Changes.importLock(ctx, it) }
        val prefs = GuardPrefs(ctx)
        p.optString("instead").takeIf { it.isNotEmpty() }?.let { s -> GuardPrefs.parseInstead(s)?.let { prefs.instead = it } }
        if (p.optBoolean("profile_chosen")) prefs.profileChosen = true

        var added = 0
        data.optJSONArray("log")?.let { a ->
            val mine = GuardLog.all(ctx)
            val seen = mine.map { "${it.optLong("t")}/${it.optString("type")}" }.toHashSet()
            val extra = (0 until a.length()).mapNotNull { a.optJSONObject(it) }
                .filter { seen.add("${it.optLong("t")}/${it.optString("type")}") }
            if (extra.isNotEmpty()) {
                GuardLog.replaceAll(ctx, (mine + extra).sortedBy { it.optLong("t") })
                added = extra.size
            }
        }
        return JSONObject().put("logAdded", added).put("delayed", v.pending.size)
    }

    private fun exportDir(ctx: Context) = File(ctx.cacheDir, "exports").apply { mkdirs(); listFiles()?.forEach { it.delete() } }

    fun writeJson(ctx: Context, name: String, text: String): File = File(exportDir(ctx), name).apply { writeText(text) }

    /** data.json plus every photo, so a restore on another phone brings the pictures too. */
    fun writeZip(ctx: Context, name: String, text: String): File {
        val out = File(exportDir(ctx), name)
        ZipOutputStream(out.outputStream().buffered()).use { zip ->
            zip.putNextEntry(ZipEntry("data.json"))
            zip.write(text.toByteArray())
            zip.closeEntry()
            // Only the photos themselves: thumbnails are made again after a restore.
            File(ctx.filesDir, PHOTOS).listFiles()?.filter { it.isFile }?.sortedBy { it.name }?.forEach { f ->
                zip.putNextEntry(ZipEntry("$PHOTOS/${f.name}"))
                f.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
        }
        return out
    }

    fun share(ctx: Context, file: File, mime: String) {
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND)
            .setType(mime)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_SUBJECT, file.name)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        ctx.startActivity(Intent.createChooser(send, "Save or send ${file.name}").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Reads a picked .json, or a .zip export (its photos go back into place). Returns the JSON text. */
    fun read(ctx: Context, uri: Uri): Pair<String, Int> {
        val cr = ctx.contentResolver
        val head = cr.openInputStream(uri)?.use { s -> ByteArray(2).also { s.read(it) } } ?: throw IllegalStateException("Could not open the file")
        if (!(head[0] == 'P'.code.toByte() && head[1] == 'K'.code.toByte())) {
            return (cr.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) } ?: "") to 0
        }
        var json: String? = null
        var photos = 0
        val dir = File(ctx.filesDir, PHOTOS).apply { mkdirs() }
        cr.openInputStream(uri)?.use { raw ->
            ZipInputStream(raw.buffered()).use { zip ->
                while (true) {
                    val e = zip.nextEntry ?: break
                    val name = e.name
                    when {
                        name == "data.json" -> json = zip.readBytes().toString(Charsets.UTF_8)
                        name.startsWith("$PHOTOS/") && !e.isDirectory -> {
                            val file = File(dir, name.removePrefix("$PHOTOS/").substringAfterLast('/'))
                            // Only plain file names inside photos/, and never overwrite.
                            if (file.parentFile == dir && !file.exists()) {
                                file.outputStream().use { zip.copyTo(it) }
                                photos++
                            }
                        }
                    }
                }
            }
        }
        return (json ?: throw IllegalStateException("No data.json in this zip")) to photos
    }
}
