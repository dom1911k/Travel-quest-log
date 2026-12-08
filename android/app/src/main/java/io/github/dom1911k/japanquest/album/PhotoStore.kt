package io.github.dom1911k.japanquest.album

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import java.io.InputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/**
 * Photos coming into the app. Every camera shot is kept twice: the full-resolution original
 * (with its EXIF) in the shared gallery under Pictures/Japan Quest, and a smaller copy in the
 * app's own storage for the screens. Gallery picks only get the app copy.
 */
object PhotoStore {
    private const val MAX_SIDE = 1600
    private const val QUALITY = 82
    const val THUMB_SIDE = 480
    private const val THUMB_QUALITY = 78
    const val ALBUM = "Japan Quest"
    const val PENDING_DIR = "camera-pending"
    private val lock = Any()

    data class Saved(val path: String, val takenAt: Long, val gallery: Boolean) {
        fun json(): JSONObject = JSONObject().put("path", path).put("takenAt", takenAt).put("gallery", gallery)
    }

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("photos", Context.MODE_PRIVATE)

    /**
     * Where the camera app writes the shot, before it is copied into place. In app files, not the
     * cache (the system may clear that), and remembered, so a shot survives Android killing the
     * app while the camera is open.
     */
    fun newCameraFile(ctx: Context): File {
        val f = File(File(ctx.filesDir, PENDING_DIR).also { it.mkdirs() }, "${System.currentTimeMillis()}.jpg")
        prefs(ctx).edit().putString("pending", f.name).putLong("pendingAt", System.currentTimeMillis()).commit()
        return f
    }

    /** The shot the camera was last opened for (also after the app was killed meanwhile). */
    fun pendingCameraFile(ctx: Context): File? =
        prefs(ctx).getString("pending", null)?.let { File(File(ctx.filesDir, PENDING_DIR), it) }

    fun clearPending(ctx: Context) {
        prefs(ctx).edit().remove("pending").remove("pendingAt").apply()
    }

    /** "photos/x.jpg" → "photos/thumbs/x.jpg". Anything else has no thumbnail. */
    fun thumbFor(path: String): String? {
        if (!path.startsWith("photos/")) return null
        val name = path.removePrefix("photos/")
        if (name.isEmpty() || name.contains('/')) return null
        return "photos/thumbs/$name"
    }

    fun uriFor(ctx: Context, f: File): Uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", f)

    /**
     * A camera shot: original to the gallery, small copy to the app. The original only goes away
     * once the app copy exists, so a failure never loses the photo.
     */
    fun saveCapture(ctx: Context, shot: File): Saved = synchronized(lock) {
        if (!shot.exists() || shot.length() == 0L) error("The camera didn't leave a photo")
        val exif = runCatching { ExifInterface(shot.absolutePath) }.getOrNull()
        val takenAt = exif?.let(::exifTime) ?: shot.lastModified().takeIf { it > 0 } ?: System.currentTimeMillis()
        val gallery = runCatching { copyToGallery(ctx, shot, takenAt) }.isSuccess
        val path = writeAppCopy(ctx, { shot.inputStream() }, orientation(exif))
        shot.delete()
        Saved(path, takenAt, gallery)
    }

    // ---- Shots the app never got back (Android killed it while the camera was open) ----

    /**
     * Saves every leftover shot in camera-pending (except [skip], the one the camera has open
     * right now) like a normal camera shot, and remembers them until the web side has made a
     * moment for each. Empty files (the camera was cancelled) are deleted.
     */
    fun rescue(ctx: Context, skip: String?): List<Saved> {
        val dir = File(ctx.filesDir, PENDING_DIR)
        val files = dir.listFiles()?.filter { it.isFile } ?: return emptyList()
        val plan = Orphans.plan(files.map { Orphans.Entry(it.name, it.length(), it.lastModified()) }, System.currentTimeMillis(), skip)
        plan.delete.forEach { File(dir, it).delete() }
        val saved = plan.rescue.mapNotNull { name -> runCatching { saveCapture(ctx, File(dir, name)) }.getOrNull() }
        saved.forEach { addRecovered(ctx, it) }
        if (pendingCameraFile(ctx)?.exists() == false) clearPending(ctx)
        return saved
    }

    fun addRecovered(ctx: Context, s: Saved) = synchronized(lock) {
        val a = recoveredArray(ctx).put(s.json())
        prefs(ctx).edit().putString("recovered", a.toString()).commit()
    }

    /** Rescued shots the web side hasn't turned into moments yet. */
    fun recovered(ctx: Context): JSONArray = synchronized(lock) { recoveredArray(ctx) }

    /** The web side made moments for these. */
    fun ackRecovered(ctx: Context, paths: Set<String>) = synchronized(lock) {
        val a = recoveredArray(ctx)
        val keep = JSONArray()
        for (i in 0 until a.length()) a.optJSONObject(i)?.takeIf { it.optString("path") !in paths }?.let { keep.put(it) }
        prefs(ctx).edit().putString("recovered", keep.toString()).commit()
    }

    private fun recoveredArray(ctx: Context): JSONArray =
        runCatching { JSONArray(prefs(ctx).getString("recovered", "[]")) }.getOrDefault(JSONArray())

    // ---- Thumbnails ----

    /** Writes the missing 480 px thumbnails for photos saved before they existed. Returns how many. */
    fun makeThumbs(ctx: Context): Int {
        val dir = File(ctx.filesDir, "photos")
        val thumbs = File(dir, "thumbs").also { it.mkdirs() }
        var n = 0
        dir.listFiles()?.filter { it.isFile && !File(thumbs, it.name).exists() }?.forEach { f ->
            if (runCatching { scaledCopy(f, File(thumbs, f.name), THUMB_SIDE, THUMB_QUALITY) }.isSuccess) n++
        }
        return n
    }

    /**
     * A smaller JPEG copy of an (upright) app photo, at most [maxSide] px. Used for thumbnails
     * and the trip book. A photo that is already small enough is copied as it is.
     */
    fun scaledCopy(src: File, dst: File, maxSide: Int, quality: Int) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(src.absolutePath, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) error("Not a photo: ${src.name}")
        dst.parentFile?.mkdirs()
        if (maxOf(bounds.outWidth, bounds.outHeight) <= maxSide) {
            src.copyTo(dst, overwrite = true)
            return
        }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
        val decoded = BitmapFactory.decodeFile(src.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: error("Couldn't read ${src.name}")
        writeScaled(decoded, dst, maxSide, quality)
        decoded.recycle()
    }

    private fun writeScaled(b: Bitmap, dst: File, maxSide: Int, quality: Int) {
        val scale = minOf(1f, maxSide.toFloat() / maxOf(b.width, b.height))
        val out = if (scale < 1f) Bitmap.createScaledBitmap(b, (b.width * scale).toInt().coerceAtLeast(1), (b.height * scale).toInt().coerceAtLeast(1), true) else b
        val tmp = File(dst.parentFile, dst.name + ".tmp")
        tmp.outputStream().use { out.compress(Bitmap.CompressFormat.JPEG, quality, it) }
        tmp.renameTo(dst)
        if (out !== b) out.recycle()
    }

    /** A photo picked from the gallery: only the app copy (it's already in the gallery). */
    fun savePicked(ctx: Context, uri: Uri): Saved {
        val cr = ctx.contentResolver
        val exif = runCatching { cr.openInputStream(uri)?.use { ExifInterface(it) } }.getOrNull()
        val takenAt = exif?.let(::exifTime) ?: System.currentTimeMillis()
        val path = writeAppCopy(ctx, { cr.openInputStream(uri) ?: error("Can't read the picked photo") }, orientation(exif))
        return Saved(path, takenAt, gallery = false)
    }

    private fun copyToGallery(ctx: Context, shot: File, takenAt: Long) {
        val name = "JQ_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date(takenAt)) + ".jpg"
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, name)
            put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/$ALBUM")
            put(MediaStore.Images.Media.DATE_TAKEN, takenAt)
            put(MediaStore.Images.Media.IS_PENDING, 1)
        }
        val cr = ctx.contentResolver
        val uri = cr.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
            ?: error("The gallery didn't take the photo")
        try {
            // Byte for byte: full resolution and the original EXIF (time, place, camera).
            cr.openOutputStream(uri)?.use { out -> shot.inputStream().use { it.copyTo(out) } } ?: error("Can't write to the gallery")
            cr.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
        } catch (e: Exception) {
            runCatching { cr.delete(uri, null, null) }
            throw e
        }
    }

    /** Downscaled to at most 1600 px, upright, as JPEG in files/photos (plus its thumbnail). Returns "photos/….jpg". */
    private fun writeAppCopy(ctx: Context, open: () -> InputStream, orientation: Int): String {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open().use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) error("That doesn't look like a photo")
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
        val decoded = open().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
            ?: error("Couldn't read the photo")
        val scale = minOf(1f, MAX_SIDE.toFloat() / maxOf(decoded.width, decoded.height))
        val m = Matrix().apply {
            postScale(scale, scale)
            when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(270f)
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
            }
        }
        val out = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true)
        val name = "${System.currentTimeMillis().toString(36)}-${(Math.random() * 1e8).toLong().toString(36)}.jpg"
        val dir = File(ctx.filesDir, "photos").also { it.mkdirs() }
        File(dir, name).outputStream().use { out.compress(Bitmap.CompressFormat.JPEG, QUALITY, it) }
        // The 480 px thumbnail for cards and the wall; the screens fall back to the full copy without it.
        runCatching { writeScaled(out, File(File(dir, "thumbs").also { it.mkdirs() }, name), THUMB_SIDE, THUMB_QUALITY) }
        if (out !== decoded) out.recycle()
        decoded.recycle()
        return "photos/$name"
    }

    private fun orientation(exif: ExifInterface?): Int =
        exif?.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) ?: ExifInterface.ORIENTATION_NORMAL

    /** When the photo was taken, by its EXIF (local time of the camera, read in this phone's zone). */
    private fun exifTime(exif: ExifInterface): Long? {
        val s = exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL) ?: exif.getAttribute(ExifInterface.TAG_DATETIME) ?: return null
        return runCatching { SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US).parse(s)?.time }.getOrNull()
    }
}

/** Which leftover files in camera-pending to rescue and which to delete. Pure, so it can be tested. */
object Orphans {
    data class Entry(val name: String, val length: Long, val modified: Long)
    data class Plan(val rescue: List<String>, val delete: List<String>)

    /** A file touched this recently may still be being written by the camera: left alone for now. */
    const val SETTLE_MS = 5_000L

    fun plan(files: List<Entry>, now: Long, skip: String?): Plan {
        val settled = files.filter { it.name != skip && it.name.endsWith(".jpg") && now - it.modified >= SETTLE_MS }
        return Plan(
            rescue = settled.filter { it.length > 0 }.sortedBy { it.modified }.map { it.name },
            delete = settled.filter { it.length == 0L }.map { it.name },
        )
    }
}
