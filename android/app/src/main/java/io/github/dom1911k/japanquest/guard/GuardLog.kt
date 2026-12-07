package io.github.dom1911k.japanquest.guard

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.time.ZoneId

/**
 * The guard's own history: sits, evening windows and emergency passes (with their reasons).
 * Small and never trimmed during the trip. One JSON object per line.
 */
object GuardLog {
    private val lock = Any()

    private fun file(ctx: Context) = File(ctx.filesDir, "guard-log.jsonl")

    fun append(ctx: Context, type: String, fill: JSONObject.() -> Unit): JSONObject {
        val now = System.currentTimeMillis()
        val o = JSONObject()
            .put("type", type)
            .put("t", now)
            .put("day", DayClock.dayKey(now, ZoneId.systemDefault()))
            .put("tz", ZoneId.systemDefault().id)
        o.fill()
        synchronized(lock) {
            try {
                file(ctx).appendText(o.toString() + "\n")
            } catch (_: Exception) {
            }
        }
        return o
    }

    fun all(ctx: Context): List<JSONObject> = synchronized(lock) {
        val f = file(ctx)
        if (!f.exists()) return emptyList()
        f.readLines().mapNotNull {
            try {
                JSONObject(it)
            } catch (_: Exception) {
                null
            }
        }
    }

    fun forDay(ctx: Context, day: String): List<JSONObject> = all(ctx).filter { it.optString("day") == day }

    fun passesGranted(ctx: Context, day: String): Int =
        forDay(ctx, day).count { it.optString("type") == "pass" && it.optString("outcome") == "granted" }

    /** Replaces the whole log (used by import, milestone 3). */
    fun replaceAll(ctx: Context, lines: List<JSONObject>) = synchronized(lock) {
        file(ctx).writeText(lines.joinToString("") { it.toString() + "\n" })
    }
}
