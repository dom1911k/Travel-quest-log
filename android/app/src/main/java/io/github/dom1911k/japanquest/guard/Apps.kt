package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream

data class AppEntry(val pkg: String, val label: String)

/** Installed-app lookups. Nothing is hardcoded by package name except as a label fallback. */
object Apps {

    fun launchable(ctx: Context): List<AppEntry> {
        val pm = ctx.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return pm.queryIntentActivities(intent, 0)
            .map { it.activityInfo.packageName to it.loadLabel(pm).toString() }
            .filter { it.first != ctx.packageName }
            .distinctBy { it.first }
            .map { AppEntry(it.first, it.second) }
            .sortedBy { it.label.lowercase() }
    }

    fun label(ctx: Context, pkg: String): String = try {
        val pm = ctx.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        pkg
    }

    fun isInstalled(ctx: Context, pkg: String): Boolean = try {
        ctx.packageManager.getApplicationInfo(pkg, 0); true
    } catch (_: Exception) {
        false
    }

    /** Every app that can open an http(s) link: all of them are browsers for blocking purposes. */
    fun browsers(ctx: Context): Set<String> {
        val pm = ctx.packageManager
        val out = HashSet<String>()
        for (scheme in listOf("http", "https")) {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse("$scheme://example.com"))
                .addCategory(Intent.CATEGORY_BROWSABLE)
            // MATCH_ALL: also browsers that are not the default.
            pm.queryIntentActivities(i, android.content.pm.PackageManager.MATCH_ALL)
                .forEach { out += it.activityInfo.packageName }
        }
        out.remove(ctx.packageName)
        return out
    }

    /** Insight Timer and AudioDharma, found by label (package names can differ by store/region). */
    fun meditationDefaults(ctx: Context): Set<String> {
        val known = setOf("com.spotlightsix.zentimerlite2")
        return launchable(ctx).filter { a ->
            val l = a.label.lowercase()
            a.pkg in known || "insight timer" in l || "audiodharma" in l || "audio dharma" in l
        }.map { it.pkg }.toSet()
    }

    fun iconBase64(ctx: Context, pkg: String, size: Int = 72): String? = try {
        val d: Drawable = ctx.packageManager.getApplicationIcon(pkg)
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        d.setBounds(0, 0, size, size)
        d.draw(c)
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } catch (_: Exception) {
        null
    }
}
