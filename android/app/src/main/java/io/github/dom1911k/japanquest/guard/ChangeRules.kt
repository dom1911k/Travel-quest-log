package io.github.dom1911k.japanquest.guard

/**
 * The 24-hour rule as pure functions. Anything that makes the guard easier to get past waits a
 * day (unblocking an app, a longer window, an earlier evening, a later latest start, a lower sit threshold, another
 * meditation app, another allowed site, leaving the strict profile, releasing the guard, an
 * earlier trip end). Anything that makes it stricter applies at once.
 */
object ChangeRules {
    const val DELAY_MS = 24 * 60 * 60_000L
    const val PHONE = "phone"
    const val STRICT = "strict"

    enum class Kind { UNBLOCK, ADD_MEDITATION, ADD_DOMAIN, EVENING_START, WINDOW_MINUTES, LATEST_START, SIT_THRESHOLD, PROFILE, RELEASE, TRIP_END }

    data class Change(val kind: Kind, val values: List<String> = emptyList(), val number: Int = 0)

    data class Pending(val id: String, val change: Change, val createdAt: Long, val dueAt: Long)

    data class Rules(
        val blocked: Set<String>,
        val meditation: Set<String>,
        val domains: Set<String>,
        val eveningStartMin: Int,
        val windowMinutes: Int,
        val sitThresholdMin: Int,
        val profile: String,
        /** The last minute the evening window can still be started. */
        val latestStartMin: Int = 22 * 60 + 30,
        /** "YYYY-MM-DD": from 04:00 that day the guard can be ended at once. Empty: no end. */
        val tripEnd: String = "",
    )

    /** A later trip end (or none) keeps the guard longer: stricter. An earlier one, or a first date, is looser. */
    fun tripEndStricter(current: String, next: String): Boolean = next.isEmpty() || (current.isNotEmpty() && next >= current)

    /** Minutes into the guard day (04:00 = 0), so 01:00 counts as later than 23:00. */
    fun guardMinute(min: Int): Int = ((min - DayClock.RESET_HOUR * 60) % (24 * 60) + 24 * 60) % (24 * 60)

    /** The latest start has to come after the evening start (in guard-day order, so 00:30 is after 18:00). */
    fun windowValid(eveningStartMin: Int, latestStartMin: Int): Boolean = guardMinute(latestStartMin) > guardMinute(eveningStartMin)

    /** Splits a wished-for [next] into what applies now and what has to wait. */
    fun split(current: Rules, next: Rules): Pair<Rules, List<Change>> {
        val delayed = mutableListOf<Change>()
        (current.blocked - next.blocked).takeIf { it.isNotEmpty() }?.let { delayed += Change(Kind.UNBLOCK, it.sorted()) }
        (next.meditation - current.meditation).takeIf { it.isNotEmpty() }?.let { delayed += Change(Kind.ADD_MEDITATION, it.sorted()) }
        (next.domains - current.domains).takeIf { it.isNotEmpty() }?.let { delayed += Change(Kind.ADD_DOMAIN, it.sorted()) }

        fun number(kind: Kind, cur: Int, wish: Int, stricter: Boolean): Int {
            if (wish == cur || stricter) return wish
            delayed += Change(kind, number = wish)
            return cur
        }
        val evening = number(
            Kind.EVENING_START, current.eveningStartMin, next.eveningStartMin,
            guardMinute(next.eveningStartMin) >= guardMinute(current.eveningStartMin),
        )
        val window = number(Kind.WINDOW_MINUTES, current.windowMinutes, next.windowMinutes, next.windowMinutes <= current.windowMinutes)
        val latest = number(
            Kind.LATEST_START, current.latestStartMin, next.latestStartMin,
            guardMinute(next.latestStartMin) <= guardMinute(current.latestStartMin),
        )
        val threshold = number(Kind.SIT_THRESHOLD, current.sitThresholdMin, next.sitThresholdMin, next.sitThresholdMin >= current.sitThresholdMin)
        val profile = if (next.profile == current.profile || next.profile == STRICT) next.profile else {
            delayed += Change(Kind.PROFILE, listOf(next.profile))
            current.profile
        }
        val tripEnd = if (next.tripEnd == current.tripEnd || tripEndStricter(current.tripEnd, next.tripEnd)) next.tripEnd else {
            delayed += Change(Kind.TRIP_END, listOf(next.tripEnd))
            current.tripEnd
        }
        val now = Rules(
            blocked = current.blocked + next.blocked,
            meditation = current.meditation intersect next.meditation,
            domains = current.domains intersect next.domains,
            eveningStartMin = evening,
            windowMinutes = window,
            sitThresholdMin = threshold,
            profile = profile,
            latestStartMin = latest,
            tripEnd = tripEnd,
        )
        return now to delayed
    }

    fun apply(r: Rules, c: Change): Rules = when (c.kind) {
        Kind.UNBLOCK -> r.copy(blocked = r.blocked - c.values.toSet())
        Kind.ADD_MEDITATION -> r.copy(meditation = r.meditation + c.values)
        Kind.ADD_DOMAIN -> r.copy(domains = r.domains + c.values)
        Kind.EVENING_START -> r.copy(eveningStartMin = c.number)
        Kind.WINDOW_MINUTES -> r.copy(windowMinutes = c.number)
        Kind.LATEST_START -> r.copy(latestStartMin = c.number)
        Kind.SIT_THRESHOLD -> r.copy(sitThresholdMin = c.number)
        Kind.PROFILE -> r.copy(profile = c.values.firstOrNull() ?: r.profile)
        Kind.RELEASE -> r
        Kind.TRIP_END -> r.copy(tripEnd = c.values.firstOrNull() ?: r.tripEnd)
    }

    /** The rules once everything that's waiting has gone through: what the settings screens show. */
    fun target(current: Rules, pending: List<Pending>): Rules = pending.fold(current) { r, p -> apply(r, p.change) }

    /**
     * Pending changes after you ask for [next]. A wait you no longer ask for is dropped (blocking an
     * app again cancels its pending unblock; a new number replaces an older pending one). New
     * loosenings start their own 24 hours; ones already waiting keep their clock.
     */
    fun reconcile(pending: List<Pending>, next: Rules, fresh: List<Change>, now: Long, newId: () -> String): List<Pending> {
        val kept = pending.mapNotNull { p ->
            val c = p.change
            val values = when (c.kind) {
                Kind.UNBLOCK -> c.values.filter { it !in next.blocked }
                Kind.ADD_MEDITATION -> c.values.filter { it in next.meditation }
                Kind.ADD_DOMAIN -> c.values.filter { it in next.domains }
                else -> c.values
            }
            val still = when (c.kind) {
                Kind.UNBLOCK, Kind.ADD_MEDITATION, Kind.ADD_DOMAIN -> values.isNotEmpty()
                Kind.EVENING_START -> next.eveningStartMin == c.number
                Kind.WINDOW_MINUTES -> next.windowMinutes == c.number
                Kind.LATEST_START -> next.latestStartMin == c.number
                Kind.SIT_THRESHOLD -> next.sitThresholdMin == c.number
                Kind.PROFILE -> next.profile == c.values.firstOrNull()
                Kind.RELEASE -> true
                Kind.TRIP_END -> next.tripEnd == c.values.firstOrNull()
            }
            if (still) p.copy(change = c.copy(values = values)) else null
        }
        val added = fresh.mapNotNull { c ->
            val waiting = kept.filter { it.change.kind == c.kind }
            val change = when (c.kind) {
                Kind.UNBLOCK, Kind.ADD_MEDITATION, Kind.ADD_DOMAIN -> {
                    val already = waiting.flatMap { it.change.values }.toSet()
                    c.copy(values = c.values.filter { it !in already }).takeIf { it.values.isNotEmpty() }
                }
                else -> c.takeIf { waiting.none { w -> w.change == c } }
            }
            change?.let { Pending(newId(), it, now, now + DELAY_MS) }
        }
        return kept + added
    }

    /** Splits [pending] into what is due at [now] and what still waits. */
    fun due(pending: List<Pending>, now: Long): Pair<List<Pending>, List<Pending>> = pending.partition { it.dueAt <= now }
}
