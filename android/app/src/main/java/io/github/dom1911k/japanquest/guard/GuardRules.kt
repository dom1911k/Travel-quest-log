package io.github.dom1911k.japanquest.guard

import java.time.ZoneId

/** The guard's rules as pure functions, so they can be unit-tested. */
object GuardRules {
    const val PASS_UNLOCK_MS = 5 * 60_000L
    const val MIN_REASON_CHARS = 12
    const val MIN_WHERE_CHARS = 8

    private val BASE_WAITS = longArrayOf(60_000L, 3 * 60_000L, 10 * 60_000L)
    private const val TIRED_WAIT = 5 * 60_000L

    /** Late evening and the night until the 04:00 reset: the tired-evening rule applies. */
    fun isTiredHours(localHour: Int): Boolean = localHour >= 20 || localHour < DayClock.RESET_HOUR

    /**
     * Wait before the [grantedToday]+1-th emergency pass of the day: 60 s, 3 min, then 10 min
     * for every pass after that. After 20:00 no wait is shorter than 5 minutes.
     */
    fun passWaitMs(grantedToday: Int, localHour: Int): Long {
        val base = BASE_WAITS[grantedToday.coerceIn(0, BASE_WAITS.size - 1)]
        return if (isTiredHours(localHour)) maxOf(base, TIRED_WAIT) else base
    }

    enum class WindowState { NEEDS_SIT, TOO_EARLY, AVAILABLE, ACTIVE, USED, TOO_LATE, STRICT }

    data class Window(val state: WindowState, val endsAt: Long = 0, val opensAt: Long = 0, val latestAt: Long = 0)

    /**
     * The one evening window: [lengthMin] minutes for all blocked apps, available once today's sit
     * is verified and the local time is past [startMin] (minutes after midnight, default 18:00).
     * After [latestStartMin] (default 22:30) it can't be started until the next guard day; one
     * started before then runs in full.
     */
    fun window(
        now: Long,
        zone: ZoneId,
        sat: Boolean,
        startMin: Int,
        lengthMin: Int,
        latestStartMin: Int,
        windowDay: String?,
        windowStartedAt: Long,
    ): Window {
        val end = windowStartedAt + lengthMin * 60_000L
        // A window keeps running to its end even if it crosses the 04:00 reset.
        if (windowStartedAt > 0 && now in windowStartedAt until end) return Window(WindowState.ACTIVE, endsAt = end)
        val day = DayClock.dayOf(now, zone)
        if (windowDay == day.toString()) return Window(WindowState.USED)
        fun at(min: Int): Long {
            var t = day.atTime(min / 60, min % 60)
            if (min < DayClock.RESET_HOUR * 60) t = t.plusDays(1) // e.g. 01:00 belongs to the same guard day
            return t.atZone(zone).toInstant().toEpochMilli()
        }
        val opensAt = at(startMin)
        val latestAt = at(latestStartMin)
        if (now >= latestAt) return Window(WindowState.TOO_LATE, opensAt = opensAt, latestAt = latestAt)
        if (!sat) return Window(WindowState.NEEDS_SIT, opensAt = opensAt, latestAt = latestAt)
        if (now < opensAt) return Window(WindowState.TOO_EARLY, opensAt = opensAt, latestAt = latestAt)
        return Window(WindowState.AVAILABLE, opensAt = opensAt, latestAt = latestAt)
    }

    /** When [pkg] stops being unlocked (0 = it is locked now). */
    fun unlockedUntil(pkg: String, now: Long, window: Window, passUnlocks: Map<String, Long>): Long {
        val w = if (window.state == WindowState.ACTIVE) window.endsAt else 0L
        val p = passUnlocks[pkg]?.takeIf { it > now } ?: 0L
        return maxOf(w, p).takeIf { it > now } ?: 0L
    }
}
