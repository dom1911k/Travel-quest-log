package io.github.dom1911k.japanquest.guard

import android.content.Context
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONObject
import java.time.ZoneId

/**
 * Milestone 0's measuring tool, kept for tuning: everything the phone tells us about the
 * meditation apps since the 04:00 reset (or a custom start), raw, plus per-signal totals that
 * use the same detector as the guard.
 */
object Diagnostics {

    fun eventName(type: Int): String = when (type) {
        1 -> "ACTIVITY_RESUMED"
        2 -> "ACTIVITY_PAUSED"
        5 -> "CONFIGURATION_CHANGE"
        7 -> "USER_INTERACTION"
        8 -> "SHORTCUT_INVOCATION"
        10 -> "NOTIFICATION_SEEN"
        11 -> "STANDBY_BUCKET_CHANGED"
        12 -> "NOTIFICATION_INTERRUPTION"
        15 -> "SCREEN_INTERACTIVE"
        16 -> "SCREEN_NON_INTERACTIVE"
        17 -> "KEYGUARD_SHOWN"
        18 -> "KEYGUARD_HIDDEN"
        19 -> "FOREGROUND_SERVICE_START"
        20 -> "FOREGROUND_SERVICE_STOP"
        23 -> "ACTIVITY_STOPPED"
        26 -> "DEVICE_SHUTDOWN"
        27 -> "DEVICE_STARTUP"
        else -> "TYPE_$type"
    }

    fun build(ctx: Context, fromOverride: Long?): JSObject {
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        val dayStart = DayClock.dayStart(now, zone)
        val from = fromOverride ?: dayStart
        val med = GuardPrefs(ctx).meditationPackages

        val usage = Signals.usage(ctx, from, now, med, withSystem = true)
        val media = Signals.media(ctx, from)
        val notif = Signals.notif(ctx, from)

        val summary = JSObject()
        for (pkg in med) {
            val fg = SitDetector.foreground(usage, pkg, from, now)
            val fgs = SitDetector.fgService(usage, pkg, from, now)
            val playing = SitDetector.mediaPlaying(media, pkg, from, now)
            val shown = SitDetector.notifShowing(notif, pkg, from, now)
            summary.put(
                pkg,
                JSObject()
                    .put("label", Apps.label(ctx, pkg))
                    .put("foregroundMs", Intervals.total(fg))
                    .put("fgServiceMs", Intervals.total(fgs))
                    .put("mediaPlayingMs", Intervals.total(playing))
                    .put("ongoingNotifMs", Intervals.total(shown))
                    .put("anyMs", Intervals.total(fg + fgs + playing + shown))
                    .put("fgServiceNoUiMs", Intervals.total(fgs + playing)),
            )
        }

        val usageArr = JSArray()
        for (r in usage) {
            usageArr.put(
                JSObject().put("t", r.t).put("pkg", r.pkg.ifEmpty { "android" }).put("cls", r.cls)
                    .put("type", r.type).put("name", eventName(r.type)),
            )
        }

        return JSObject()
            .put("now", now)
            .put("from", from)
            .put("dayStart", dayStart)
            .put("timezone", zone.id)
            .put("dayKey", DayClock.dayKey(now, zone))
            .put("meditationPackages", JSArray(med.map { JSObject().put("pkg", it).put("label", Apps.label(ctx, it)) }))
            .put("summary", summary)
            .put("usage", usageArr)
            .put("media", toArr(DiagLog.read(ctx, DiagLog.MEDIA, from)))
            .put("notifications", toArr(DiagLog.read(ctx, DiagLog.NOTIF, from)))
            .put("audio", toArr(DiagLog.read(ctx, DiagLog.AUDIO, from)))
            .put("windows", toArr(DiagLog.read(ctx, DiagLog.WINDOW, from).takeLast(300)))
            .put("service", toArr(DiagLog.read(ctx, DiagLog.SERVICE, from - 7 * 86_400_000L).takeLast(100)))
    }

    private fun toArr(list: List<JSONObject>): JSArray {
        val a = JSArray()
        list.forEach { a.put(it) }
        return a
    }
}
