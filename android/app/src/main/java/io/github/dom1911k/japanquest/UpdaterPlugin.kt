package io.github.dom1911k.japanquest

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Downloads a new APK from GitHub Releases and hands it to Android's package installer, so
 * updates work without a browser (browsers get blocked by the guard). Android only accepts it
 * as an update if it is signed with the same key as the installed app, so all data is kept.
 */
@CapacitorPlugin(name = "Updater")
class UpdaterPlugin : Plugin() {

    @PluginMethod
    fun canInstall(call: PluginCall) {
        call.resolve(JSObject().put("allowed", context.packageManager.canRequestPackageInstalls()))
    }

    @PluginMethod
    fun openInstallSettings(call: PluginCall) {
        val i = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
        call.resolve()
    }

    @PluginMethod
    fun downloadAndInstall(call: PluginCall) {
        val url = call.getString("url")
        if (url == null || !url.startsWith("https://")) return call.reject("Invalid download URL")
        Thread {
            try {
                val dir = File(context.cacheDir, "updates")
                if (!dir.exists() && !dir.mkdirs()) throw Exception("Cannot create download folder")
                dir.listFiles()?.forEach { it.delete() }
                val apk = File(dir, "japan-quest-update.apk")
                download(url, apk)
                install(apk)
                call.resolve()
            } catch (e: Exception) {
                call.reject("Download failed: ${e.message}")
            }
        }.start()
    }

    private fun download(start: String, out: File) {
        var url = start
        var c: HttpURLConnection? = null
        // GitHub redirects release downloads to its CDN; follow up to 5 redirects.
        for (i in 0 until 6) {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 20_000
            conn.readTimeout = 30_000
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc == null || !loc.startsWith("https://")) throw Exception("Bad redirect")
                url = loc
                continue
            }
            if (code != 200) throw Exception("HTTP $code")
            c = conn
            break
        }
        val conn = c ?: throw Exception("Too many redirects")
        val total = conn.contentLengthLong
        var loaded = 0L
        var lastReport = 0L
        try {
            conn.inputStream.use { input ->
                FileOutputStream(out).use { os ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        os.write(buf, 0, n)
                        loaded += n
                        if (loaded - lastReport > 256 * 1024 || loaded == total) {
                            lastReport = loaded
                            notifyListeners("progress", JSObject().put("loaded", loaded).put("total", total))
                        }
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        if (total > 0 && loaded != total) throw Exception("Download incomplete")
    }

    private fun install(apk: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
        val i = Intent(Intent.ACTION_VIEW)
        i.setDataAndType(uri, "application/vnd.android.package-archive")
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
    }
}
