package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.GuardRules.WindowState
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class GuardRulesTest {
    private val min = 60_000L
    private val tokyo = ZoneId.of("Asia/Tokyo")
    private val berlin = ZoneId.of("Europe/Berlin")

    private fun ms(zone: ZoneId, d: Int, h: Int, mi: Int = 0) =
        ZonedDateTime.of(2026, 12, d, h, mi, 0, 0, zone).toInstant().toEpochMilli()

    @Test
    fun waitsEscalatePerPass() {
        assertEquals(1 * min, GuardRules.passWaitMs(0, 10))
        assertEquals(3 * min, GuardRules.passWaitMs(1, 10))
        assertEquals(10 * min, GuardRules.passWaitMs(2, 10))
        assertEquals(10 * min, GuardRules.passWaitMs(7, 10))
    }

    @Test
    fun tiredEveningRuleMakesShortWaitsFiveMinutes() {
        assertEquals(1 * min, GuardRules.passWaitMs(0, 19))
        assertEquals(5 * min, GuardRules.passWaitMs(0, 20))
        assertEquals(5 * min, GuardRules.passWaitMs(1, 22))
        assertEquals(10 * min, GuardRules.passWaitMs(2, 23))
        // The night before the 04:00 reset still counts as evening.
        assertEquals(5 * min, GuardRules.passWaitMs(0, 2))
        assertEquals(1 * min, GuardRules.passWaitMs(0, 4))
    }

    private fun window(now: Long, sat: Boolean, day: String? = null, started: Long = 0, zone: ZoneId = tokyo, latest: Int = 22 * 60 + 30) =
        GuardRules.window(now, zone, sat, 18 * 60, 15, latest, day, started)

    @Test
    fun windowNeedsTheSitThenTheEvening() {
        assertEquals(WindowState.NEEDS_SIT, window(ms(tokyo, 10, 19), sat = false).state)
        assertEquals(WindowState.TOO_EARLY, window(ms(tokyo, 10, 17, 59), sat = true).state)
        assertEquals(ms(tokyo, 10, 18), window(ms(tokyo, 10, 9), sat = true).opensAt)
        assertEquals(WindowState.AVAILABLE, window(ms(tokyo, 10, 18), sat = true).state)
        // After midnight it is still the same guard day: available if the latest start is later.
        assertEquals(WindowState.AVAILABLE, window(ms(tokyo, 11, 1), sat = true, latest = 2 * 60).state)
    }

    @Test
    fun afterTheLatestStartItWaitsForTomorrow() {
        assertEquals(WindowState.AVAILABLE, window(ms(tokyo, 10, 22, 29), sat = true).state)
        val late = window(ms(tokyo, 10, 22, 30), sat = true)
        assertEquals(WindowState.TOO_LATE, late.state)
        assertEquals(ms(tokyo, 10, 22, 30), late.latestAt)
        // Too late wins over a missing sit: a sit wouldn't open anything any more.
        assertEquals(WindowState.TOO_LATE, window(ms(tokyo, 11, 1), sat = false).state)
        // The next guard day starts fresh at 04:00.
        assertEquals(WindowState.NEEDS_SIT, window(ms(tokyo, 11, 4), sat = false).state)
        assertEquals(WindowState.AVAILABLE, window(ms(tokyo, 11, 18), sat = true).state)
    }

    @Test
    fun aWindowStartedBeforeTheCutoffRunsInFull() {
        val start = ms(tokyo, 10, 22, 25)
        val w = window(ms(tokyo, 10, 22, 35), sat = true, day = "2026-12-10", started = start)
        assertEquals(WindowState.ACTIVE, w.state)
        assertEquals(start + 15 * min, w.endsAt)
        assertEquals(WindowState.USED, window(ms(tokyo, 10, 22, 41), sat = true, day = "2026-12-10", started = start).state)
    }

    @Test
    fun windowRunsOnceThenIsUsedUntilTheReset() {
        val start = ms(tokyo, 10, 21)
        val active = window(start + 5 * min, sat = true, day = "2026-12-10", started = start)
        assertEquals(WindowState.ACTIVE, active.state)
        assertEquals(start + 15 * min, active.endsAt)
        assertEquals(WindowState.USED, window(start + 15 * min, sat = true, day = "2026-12-10", started = start).state)
        assertEquals(WindowState.USED, window(ms(tokyo, 11, 3, 59), sat = true, day = "2026-12-10", started = start).state)
        // New day at 04:00: needs a new sit.
        assertEquals(WindowState.NEEDS_SIT, window(ms(tokyo, 11, 4), sat = false, day = "2026-12-10", started = start).state)
    }

    @Test
    fun windowStartedJustBeforeResetRunsToItsEnd() {
        val start = ms(tokyo, 11, 3, 55)
        assertEquals(WindowState.ACTIVE, window(ms(tokyo, 11, 4, 5), sat = false, day = "2026-12-10", started = start).state)
    }

    @Test
    fun landingInTokyoStartsANewDay() {
        // Window used on Dec 9 in Berlin at 20:00 (= Dec 10, 04:00 Tokyo). After landing it is a new day.
        val start = ms(berlin, 9, 20)
        val inTokyo = ms(tokyo, 10, 19)
        assertEquals(WindowState.AVAILABLE, window(inTokyo, sat = true, day = "2026-12-09", started = start).state)
        assertEquals(WindowState.USED, window(ms(berlin, 9, 23), sat = true, day = "2026-12-09", started = start, zone = berlin).state)
    }

    @Test
    fun unlockedByWindowOrByPassForThatAppOnly() {
        val now = 1_000_000L
        val active = GuardRules.Window(WindowState.ACTIVE, endsAt = now + 10 * min)
        val used = GuardRules.Window(WindowState.USED)
        assertEquals(now + 10 * min, GuardRules.unlockedUntil("chrome", now, active, emptyMap()))
        assertEquals(now + 3 * min, GuardRules.unlockedUntil("chrome", now, used, mapOf("chrome" to now + 3 * min)))
        assertEquals(0L, GuardRules.unlockedUntil("youtube", now, used, mapOf("chrome" to now + 3 * min)))
        assertEquals(0L, GuardRules.unlockedUntil("chrome", now, used, mapOf("chrome" to now - 1)))
    }
}
