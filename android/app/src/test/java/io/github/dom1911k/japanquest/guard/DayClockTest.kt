package io.github.dom1911k.japanquest.guard

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class DayClockTest {
    private val berlin = ZoneId.of("Europe/Berlin")
    private val tokyo = ZoneId.of("Asia/Tokyo")

    private fun ms(zone: ZoneId, y: Int, mo: Int, d: Int, h: Int, mi: Int = 0) =
        ZonedDateTime.of(y, mo, d, h, mi, 0, 0, zone).toInstant().toEpochMilli()

    @Test
    fun before4amBelongsToYesterday() {
        assertEquals("2026-12-10", DayClock.dayKey(ms(tokyo, 2026, 12, 11, 3, 59), tokyo))
        assertEquals("2026-12-11", DayClock.dayKey(ms(tokyo, 2026, 12, 11, 4, 0), tokyo))
    }

    @Test
    fun dayStartIsLocal4am() {
        val now = ms(tokyo, 2026, 12, 11, 2, 30)
        assertEquals(ms(tokyo, 2026, 12, 10, 4), DayClock.dayStart(now, tokyo))
        assertEquals(ms(tokyo, 2026, 12, 11, 4), DayClock.nextReset(now, tokyo))
    }

    @Test
    fun sameInstantGivesDifferentDaysAcrossTimezoneChange() {
        // Dec 9, 21:00 in Berlin is Dec 10, 05:00 in Tokyo: landing flips the day forward.
        val instant = ms(berlin, 2026, 12, 9, 21)
        assertEquals("2026-12-09", DayClock.dayKey(instant, berlin))
        assertEquals("2026-12-10", DayClock.dayKey(instant, tokyo))
        assertEquals(ms(tokyo, 2026, 12, 10, 4), DayClock.dayStart(instant, tokyo))
    }

    @Test
    fun flyingWestCanRepeatADay() {
        // Jan 11, 03:00 Tokyo (still Jan 10's day) is Jan 10, 19:00 in Berlin: same day key.
        val instant = ms(tokyo, 2027, 1, 11, 3)
        assertEquals("2027-01-10", DayClock.dayKey(instant, tokyo))
        assertEquals("2027-01-10", DayClock.dayKey(instant, berlin))
    }

    @Test
    fun dstDayStillResetsAt4() {
        // Berlin switches to summer time on 2027-03-28 at 02:00 -> 03:00.
        val now = ms(berlin, 2027, 3, 28, 12)
        assertEquals(ms(berlin, 2027, 3, 28, 4), DayClock.dayStart(now, berlin))
    }
}
