package io.github.dom1911k.japanquest.guard

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The guard's day starts at 04:00 local time, in whatever timezone the phone is in right now
 * (CET at home, JST in Japan). Pure functions so they can be unit-tested.
 */
object DayClock {
    const val RESET_HOUR = 4

    /** The local calendar date this moment belongs to (04:00–03:59 counts as one day). */
    fun dayOf(nowMs: Long, zone: ZoneId): LocalDate {
        val now = Instant.ofEpochMilli(nowMs).atZone(zone)
        val date = now.toLocalDate()
        return if (now.hour < RESET_HOUR) date.minusDays(1) else date
    }

    /** "2026-12-10": the key used for per-day state and logs. */
    fun dayKey(nowMs: Long, zone: ZoneId): String = dayOf(nowMs, zone).toString()

    /** Epoch millis of the most recent 04:00 reset in [zone]. */
    fun dayStart(nowMs: Long, zone: ZoneId): Long =
        dayOf(nowMs, zone).atTime(RESET_HOUR, 0).atZone(zone).toInstant().toEpochMilli()

    /** Epoch millis of the next 04:00 reset in [zone]. */
    fun nextReset(nowMs: Long, zone: ZoneId): Long =
        dayOf(nowMs, zone).plusDays(1).atTime(RESET_HOUR, 0).atZone(zone).toInstant().toEpochMilli()
}
