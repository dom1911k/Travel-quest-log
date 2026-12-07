package io.github.dom1911k.japanquest.guard

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONObject
import java.time.ZoneId

/**
 * Milestone 0's measuring tool: everything the phone tells us about the meditation apps since the
 * 04:00 reset (or a custom start), raw, plus per-source minute totals.
 */
object Diagnostics {

    private val SYSTEM_TYPES = setOf(15, 16, 17, 18, 26, 27)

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

    data class UsageRow(val t: Long, val pkg: String, val cls: String, val type: Int)

    fun usageEvents(ctx: Context, from: Long, to: Long, pkgs: Set<String>): List<UsageRow> {
        val usm = ctx.getSystemService(UsageStatsManager::class.java) ?: return emptyList()
        val rows = ArrayList<UsageRow>()
        val events = usm.queryEvents(from, to) ?: return rows
        val e = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val pkg = e.packageName ?: ""
            if (pkg in pkgs || e.eventType in SYSTEM_TYPES) {
                rows += UsageRow(e.timeStamp, pkg, e.className ?: "", e.eventType)
            }
        }
        return rows
    }

    fun build(ctx: Context, fromOverride: Long?): JSObject {
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        val dayStart = DayClock.dayStart(now, zone)
        val from = fromOverride ?: dayStart
        val prefs = GuardPrefs(ctx)
        val med = prefs.meditationPackages

        val usage = try {
            usageEvents(ctx, from, now, med)
        } catch (_: Exception) {
            emptyList()
        }
        val media = DiagLog.read(ctx, DiagLog.MEDIA, from)
        val notif = DiagLog.read(ctx, DiagLog.NOTIF, from)
        val window = DiagLog.read(ctx, DiagLog.WINDOW, from)
        val service = DiagLog.read(ctx, DiagLog.SERVICE, from - 7 * 86_400_000L)

        val summary = JSObject()
        for (pkg in med) {
            val fg = Intervals.fromToggles(
                usage.filter { it.pkg == pkg && it.type in setOf(1, 2, 23) }
                    .map { Toggle(it.t, it.cls, it.type == 1) },
                from, now, true,
            )
            val fgs = Intervals.fromToggles(
                usage.filter { it.pkg == pkg && it.type in setOf(19, 20) }
                    .map { Toggle(it.t, it.cls, it.type == 19) },
                from, now, true,
            )
            val playing = Intervals.fromToggles(
                media.filter { it.optBoolean("reset") || it.optString("pkg") == pkg }.map {
                    if (it.optBoolean("reset")) Toggle(it.optLong("t"), Toggle.RESET, false)
                    else Toggle(it.optLong("t"), it.optString("key"), it.optInt("state") == 3)
                },
                from, now, false,
            )
            val ongoing = Intervals.fromToggles(
                notif.filter { it.optBoolean("reset") || it.optString("pkg") == pkg }.map {
                    if (it.optBoolean("reset")) Toggle(it.optLong("t"), Toggle.RESET, false)
                    // An update that drops the ongoing flag (e.g. "session complete") ends the span too.
                    else Toggle(it.optLong("t"), it.optString("key"), it.optString("what") != "removed" && it.optBoolean("ongoing"))
                },
                from, now, false,
            )
            summary.put(
                pkg,
                JSObject()
                    .put("label", Apps.label(ctx, pkg))
                    .put("foregroundMs", Intervals.total(fg))
                    .put("fgServiceMs", Intervals.total(fgs))
                    .put("mediaPlayingMs", Intervals.total(playing))
                    .put("ongoingNotifMs", Intervals.total(ongoing))
                    .put("anyMs", Intervals.total(fg + fgs + playing + ongoing))
                    .put("fgServiceNoUiMs", Intervals.total(fgs + playing)),
            )
        }

        val usageArr = JSArray()
        for (r in usage) {
            usageArr.put(
                JSObject().put("t", r.t).put("pkg", r.pkg).put("cls", r.cls)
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
            .put("media", toArr(media))
            .put("notifications", toArr(notif))
            .put("windows", toArr(window.takeLast(300)))
            .put("service", toArr(service.takeLast(100)))
    }

    private fun toArr(list: List<JSONObject>): JSArray {
        val a = JSArray()
        list.forEach { a.put(it) }
        return a
    }
}
