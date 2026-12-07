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

/**
 * Photos coming into the app. Every camera shot is kept twice: the full-resolution original
 * (with its EXIF) in the shared gallery under Pictures/Japan Quest, and a smaller copy in the
 * app's own storage for the screens. Gallery picks only get the app copy.
 */
object PhotoStore {
    private const val MAX_SIDE = 1600
    private const val QUALITY = 82
    const val ALBUM = "Japan Quest"

    data class Saved(val path: String, val takenAt: Long, val gallery: Boolean)

    /** Where the camera app writes the shot, before it is copied into place. */
    fun newCameraFile(ctx: Context): File =
        File(ctx.cacheDir, "camera/${System.currentTimeMillis()}.jpg").also { it.parentFile?.mkdirs() }

    fun uriFor(ctx: Context, f: File): Uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", f)

    /**
     * A camera shot: original to the gallery, small copy to the app. The original only goes away
     * once the app copy exists, so a failure never loses the photo.
     */
    fun saveCapture(ctx: Context, shot: File): Saved {
        val exif = runCatching { ExifInterface(shot.absolutePath) }.getOrNull()
        val takenAt = exif?.let(::exifTime) ?: shot.lastModified().takeIf { it > 0 } ?: System.currentTimeMillis()
        val gallery = runCatching { copyToGallery(ctx, shot, takenAt) }.isSuccess
        val path = writeAppCopy(ctx, { shot.inputStream() }, orientation(exif))
        shot.delete()
        return Saved(path, takenAt, gallery)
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

    /** Downscaled to at most 1600 px, upright, as JPEG in files/photos. Returns "photos/….jpg". */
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
