package io.github.dom1911k.japanquest.guard

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Small append-only JSON-lines logs in app storage, written by the services (which run without
 * the WebView) and read by the diagnostic screen. Each file is trimmed to its newest lines.
 */
object DiagLog {
    const val MEDIA = "media"
    const val NOTIF = "notif"
    const val WINDOW = "window"
    const val SERVICE = "service"
    const val AUDIO = "audio"
    /** Errors in the app's own screens (render errors, uncaught errors and rejections). */
    const val APP = "app"
    val ALL = listOf(MEDIA, NOTIF, WINDOW, SERVICE, AUDIO, APP)

    private const val MAX_BYTES = 400_000L
    private const val KEEP_LINES = 1500
    private val lock = Any()

    private fun file(ctx: Context, name: String): File {
        val dir = File(ctx.filesDir, "diag")
        if (!dir.exists()) dir.mkdirs()
        return File(dir, "$name.jsonl")
    }

    fun append(ctx: Context, name: String, obj: JSONObject) {
        if (!obj.has("t")) obj.put("t", System.currentTimeMillis())
        synchronized(lock) {
            try {
                val f = file(ctx, name)
                f.appendText(obj.toString() + "\n")
                if (f.length() > MAX_BYTES) {
                    val lines = f.readLines()
                    f.writeText(lines.takeLast(KEEP_LINES).joinToString("\n", postfix = "\n"))
                }
            } catch (_: Exception) {
                // Logging must never break the guard.
            }
        }
    }

    fun read(ctx: Context, name: String, since: Long): List<JSONObject> = synchronized(lock) {
        val f = file(ctx, name)
        if (!f.exists()) return emptyList()
        f.readLines().mapNotNull { line ->
            try {
                JSONObject(line).takeIf { it.optLong("t") >= since }
            } catch (_: Exception) {
                null
            }
        }
    }

    fun clear(ctx: Context) = synchronized(lock) {
        for (n in ALL) file(ctx, n).delete()
    }

    fun service(ctx: Context, event: String) =
        append(ctx, SERVICE, JSONObject().put("event", event))
}
