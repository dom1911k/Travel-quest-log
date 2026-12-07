package io.github.dom1911k.japanquest.guard

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context

/** Reads the raw sit signals from Android (usage events) and from our own logs (media, notifications). */
object Signals {
    /** Screen on/off, keyguard and boot events: context for the diagnostic report. */
    val SYSTEM_TYPES = setOf(15, 16, 17, 18, 26, 27)

    fun usage(ctx: Context, from: Long, to: Long, pkgs: Set<String>, withSystem: Boolean = false): List<UsageRow> {
        val usm = ctx.getSystemService(UsageStatsManager::class.java) ?: return emptyList()
        val rows = ArrayList<UsageRow>()
        val events = try {
            usm.queryEvents(from, to)
        } catch (_: Exception) {
            null
        } ?: return rows
        val e = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val pkg = e.packageName ?: ""
            if (pkg in pkgs || (withSystem && e.eventType in SYSTEM_TYPES)) {
                rows += UsageRow(e.timeStamp, pkg, e.className ?: "", e.eventType)
            }
        }
        return rows
    }

    fun media(ctx: Context, from: Long): List<MediaRow> =
        DiagLog.read(ctx, DiagLog.MEDIA, from).map {
            if (it.optBoolean("reset")) MediaRow(it.optLong("t"), "", "", false, reset = true)
            else MediaRow(it.optLong("t"), it.optString("pkg"), it.optString("key"), it.optInt("state") == 3)
        }

    fun notif(ctx: Context, from: Long): List<NotifRow> =
        DiagLog.read(ctx, DiagLog.NOTIF, from).map {
            if (it.optBoolean("reset")) NotifRow(it.optLong("t"), "", "", false, reset = true)
            else NotifRow(
                it.optLong("t"), it.optString("pkg"), it.optString("key"),
                // Measured: Insight Timer's notification is fgs=true, media=true, ongoing=false (Android 14+).
                it.optString("what") != "removed" && (it.optBoolean("fgs") || it.optBoolean("media") || it.optBoolean("ongoing")),
            )
        }
}
