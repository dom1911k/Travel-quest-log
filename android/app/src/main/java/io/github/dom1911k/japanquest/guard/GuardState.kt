package io.github.dom1911k.japanquest.guard

import android.content.Context
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

data class SitInfo(
    val sat: Boolean,
    val method: String?,
    val detail: String?,
    val autoMs: Long,
    val thresholdMs: Long,
)

data class Snapshot(
    val now: Long,
    val day: String,
    val sit: SitInfo,
    val window: GuardRules.Window,
    val passesToday: Int,
    val nextWaitMs: Long,
)

/** Reads and changes the guard's day state. Used by the block screen, the plugin and the service. */
object GuardState {
    private val sitLock = Any()

    private fun zone(): ZoneId = ZoneId.systemDefault()

    /** Today's sit: a logged sit (timer, manual, or an earlier auto detection), else auto-detect now. */
    fun sit(ctx: Context, now: Long = System.currentTimeMillis()): SitInfo = synchronized(sitLock) {
        val prefs = GuardPrefs(ctx)
        val zone = zone()
        val day = DayClock.dayKey(now, zone)
        val from = DayClock.dayStart(now, zone)
        val thresholdMs = prefs.sitThresholdMin * 60_000L
        val med = prefs.meditationPackages
        val usage = Signals.usage(ctx, from, now, med)
        val media = Signals.media(ctx, from)
        val notif = Signals.notif(ctx, from)
        val autoMs = SitDetector.activeMs(usage, media, notif, med, from, now)

        completeTimerIfDue(ctx, now)
        val logged = GuardLog.forDay(ctx, day).firstOrNull { it.optString("type") == "sit" }
        if (logged != null) return SitInfo(true, logged.optString("method"), describe(logged), autoMs, thresholdMs)

        if (autoMs >= thresholdMs) {
            val best = med.maxByOrNull { Intervals.total(SitDetector.activeSpans(usage, media, notif, it, from, now)) }
            val entry = GuardLog.append(ctx, "sit") {
                put("method", "auto")
                put("minutes", autoMs / 60_000)
                put("app", best?.let { Apps.label(ctx, it) } ?: "meditation app")
            }
            return SitInfo(true, "auto", describe(entry), autoMs, thresholdMs)
        }
        return SitInfo(false, null, null, autoMs, thresholdMs)
    }

    /**
     * Logs the in-app timer's sit once its time is up. Called by the timer service at the end, and
     * by [sit] in case the service was killed before it could ring. Idempotent.
     */
    fun completeTimerIfDue(ctx: Context, now: Long = System.currentTimeMillis()): Boolean = synchronized(sitLock) {
        val p = GuardPrefs(ctx)
        val started = p.timerStartedAt
        val duration = p.timerDurationMs
        if (started == 0L || now < started + duration) return false
        p.timerStartedAt = 0L
        p.timerDurationMs = 0L
        GuardLog.append(ctx, "sit") {
            put("method", "timer")
            put("minutes", duration / 60_000)
        }
        return true
    }

    fun describe(o: JSONObject): String = when (o.optString("method")) {
        "auto" -> "${o.optString("app")}, ${o.optLong("minutes")} min"
        "timer" -> "In-app timer, ${o.optLong("minutes")} min"
        "manual" -> "Without the phone: ${o.optString("where")}"
        else -> "Done"
    }

    fun window(ctx: Context, sat: Boolean, now: Long = System.currentTimeMillis()): GuardRules.Window {
        val p = GuardPrefs(ctx)
        if (p.strict) return GuardRules.Window(GuardRules.WindowState.STRICT)
        return GuardRules.window(now, zone(), sat, p.eveningStartMin, p.windowMinutes, p.windowLatestStartMin, p.windowDay, p.windowStartedAt)
    }

    /** Fast path for the accessibility service: no usage query (an ACTIVE window doesn't depend on the sit). */
    fun unlockedUntil(ctx: Context, pkg: String, now: Long = System.currentTimeMillis()): Long {
        val p = GuardPrefs(ctx)
        if (p.strict) return 0L
        return GuardRules.unlockedUntil(pkg, now, window(ctx, sat = false, now = now), p.passUnlocks)
    }

    fun nextWaitMs(ctx: Context, now: Long = System.currentTimeMillis()): Long {
        val day = DayClock.dayKey(now, zone())
        val hour = Instant.ofEpochMilli(now).atZone(zone()).hour
        return GuardRules.passWaitMs(GuardLog.passesGranted(ctx, day), hour)
    }

    fun snapshot(ctx: Context): Snapshot {
        val now = System.currentTimeMillis()
        Changes.applyDue(ctx, now)
        val day = DayClock.dayKey(now, zone())
        val sit = sit(ctx, now)
        return Snapshot(now, day, sit, window(ctx, sit.sat, now), GuardLog.passesGranted(ctx, day), nextWaitMs(ctx, now))
    }

    /** Starts today's window if it is available. Returns the window after the attempt. */
    fun startWindow(ctx: Context): GuardRules.Window {
        val now = System.currentTimeMillis()
        val sit = sit(ctx, now)
        val w = window(ctx, sit.sat, now)
        if (w.state != GuardRules.WindowState.AVAILABLE) return w
        val p = GuardPrefs(ctx)
        p.windowDay = DayClock.dayKey(now, zone())
        p.windowStartedAt = now
        GuardLog.append(ctx, "window") { put("minutes", p.windowMinutes) }
        GuardAccessibilityService.recheck()
        return window(ctx, sit.sat, now)
    }

    fun grantPass(ctx: Context, pkg: String, reason: String, waitMs: Long) {
        val now = System.currentTimeMillis()
        val p = GuardPrefs(ctx)
        if (p.strict) return // the strict device has no emergency pass
        p.passUnlocks = p.passUnlocks + (pkg to now + GuardRules.PASS_UNLOCK_MS)
        GuardLog.append(ctx, "pass") {
            put("outcome", "granted")
            put("pkg", pkg)
            put("app", Apps.label(ctx, pkg))
            put("reason", reason)
            put("waitMs", waitMs)
        }
        GuardAccessibilityService.recheck()
    }

    fun logCancelledPass(ctx: Context, pkg: String, reason: String, waitMs: Long, waitedMs: Long) {
        GuardLog.append(ctx, "pass") {
            put("outcome", "cancelled")
            put("pkg", pkg)
            put("app", Apps.label(ctx, pkg))
            put("reason", reason)
            put("waitMs", waitMs)
            put("waitedMs", waitedMs)
        }
    }

    fun confirmManualSit(ctx: Context, where: String): Boolean {
        if (where.trim().length < GuardRules.MIN_WHERE_CHARS) return false
        GuardLog.append(ctx, "sit") {
            put("method", "manual")
            put("where", where.trim())
        }
        return true
    }
}
