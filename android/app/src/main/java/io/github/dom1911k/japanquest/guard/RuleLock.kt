package io.github.dom1911k.japanquest.guard

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Locking the rules for longer than the 24-hour rule. While locked, nothing can be loosened at
 * all, not even with a wait (see [ChangeRules] for what counts as looser); stricter changes still
 * apply at once. A lock can be extended at once, never shortened or cancelled, and never outlives
 * the trip. Pure functions (unit-tested).
 */
object RuleLock {
    /** The lengths offered, in guard days. "Until the trip ends" is a null length. */
    val CHOICES = listOf(3, 7, 14)

    /** 04:00 on [day] in [zone]. */
    fun at(day: LocalDate, zone: ZoneId): Long = day.atTime(DayClock.RESET_HOUR, 0).atZone(zone).toInstant().toEpochMilli()

    /**
     * When a lock chosen at [nowMs] ends: 04:00 [days] guard days from today, or at the trip end
     * when [days] is null; never after 04:00 on the trip end day. Null if that isn't in the
     * future, or for "until the trip ends" without a trip end.
     */
    fun end(nowMs: Long, days: Int?, tripEnd: String, zone: ZoneId): Long? {
        val chosen = days?.let { at(DayClock.dayOf(nowMs, zone).plusDays(it.toLong()), zone) }
        val cap = tripEnd.takeIf { it.isNotEmpty() }?.let { runCatching { at(LocalDate.parse(it), zone) }.getOrNull() }
        val e = listOfNotNull(chosen, cap).minOrNull() ?: return null
        return e.takeIf { it > nowMs }
    }

    fun locked(until: Long, nowMs: Long): Boolean = until > nowMs

    /** What a wished-for change would loosen. While locked, a request with any of it is refused. */
    fun loosening(current: ChangeRules.Rules, next: ChangeRules.Rules): List<ChangeRules.Change> = ChangeRules.split(current, next).second

    data class Started(val until: Long, val cancelled: List<ChangeRules.Pending>)

    /**
     * Starting or extending a lock to [nextUntil]. Null if it would shorten a running lock.
     * Every waiting change is a loosening (or the release), so all of them are cancelled.
     */
    fun start(currentUntil: Long, nextUntil: Long, pending: List<ChangeRules.Pending>, nowMs: Long): Started? {
        if (nextUntil <= nowMs) return null
        if (locked(currentUntil, nowMs) && nextUntil < currentUntil) return null
        return Started(maxOf(nextUntil, currentUntil), pending)
    }

    /** "Mon, Dec 21 · 04:00". */
    fun label(until: Long, zone: ZoneId): String =
        DateTimeFormatter.ofPattern("EEE, MMM d · HH:mm", Locale.ENGLISH).format(Instant.ofEpochMilli(until).atZone(zone))

    fun lockedText(until: Long, zone: ZoneId): String = "The rules are locked until ${label(until, zone)}."
}
