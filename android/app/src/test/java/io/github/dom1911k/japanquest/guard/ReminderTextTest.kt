package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.ReminderText.State
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class ReminderTextTest {
    private val trip = State("2026-12-15", tripStart = "2026-12-09", tripEnd = "2027-01-11")

    @Test
    fun listsWhatIsStillOpen() {
        assertEquals("1 journal page · pick tomorrow's one thing · star today's photo", ReminderText.build(trip.copy(photos = 3), "2026-12-15"))
        assertEquals("pick tomorrow's one thing", ReminderText.build(trip.copy(journal = true), "2026-12-15"))
        assertEquals("1 journal page · star today's photo", ReminderText.build(trip.copy(picked = true, photos = 1), "2026-12-15"))
    }

    @Test
    fun nothingOpenNothingSent() {
        assertNull(ReminderText.build(trip.copy(journal = true, picked = true, photos = 2, starred = true), "2026-12-15"))
        // No photos today: nothing to star.
        assertNull(ReminderText.build(trip.copy(journal = true, picked = true), "2026-12-15"))
    }

    @Test
    fun noPickAfterTheLastDayOrBeforeTheTrip() {
        val last = trip.copy(day = "2027-01-11", journal = true)
        assertNull(ReminderText.build(last, "2027-01-11"))
        assertEquals("pick tomorrow's one thing", ReminderText.build(trip.copy(day = "2026-12-08", journal = true), "2026-12-08"))
        assertNull(ReminderText.build(trip.copy(day = "2026-12-01", journal = true), "2026-12-01"))
    }

    @Test
    fun aStateFromYesterdayCountsAsNothingDone() {
        val yesterday = trip.copy(journal = true, picked = true, photos = 4, starred = true)
        assertEquals("1 journal page · pick tomorrow's one thing", ReminderText.build(yesterday, "2026-12-16"))
        assertEquals("1 journal page", ReminderText.build(null, "2026-12-16"))
    }

    @Test
    fun nextAlarmIsTodayOrTomorrow() {
        val zone = ZoneId.of("Asia/Tokyo")
        fun ms(d: Int, h: Int, m: Int) = ZonedDateTime.of(2026, 12, d, h, m, 0, 0, zone).toInstant().toEpochMilli()
        assertEquals(ms(15, 21, 0), Reminder.nextAt(ms(15, 18, 0), 21 * 60, zone))
        assertEquals(ms(16, 21, 0), Reminder.nextAt(ms(15, 21, 0), 21 * 60, zone))
        assertEquals(ms(16, 21, 0), Reminder.nextAt(ms(15, 22, 30), 21 * 60, zone))
    }

    @Test
    fun onWorkDaysTheReminderWaitsUntil2315() {
        val zone = ZoneId.of("Asia/Tokyo")
        fun ms(d: Int, h: Int, m: Int) = ZonedDateTime.of(2026, 12, d, h, m, 0, 0, zone).toInstant().toEpochMilli()
        val work = setOf("2026-12-16", "2026-12-17")
        // The 16th is a work day: 23:15, not 21:00.
        assertEquals(ms(16, 23, 15), Reminder.nextAt(ms(16, 12, 0), 21 * 60, zone, work))
        assertEquals(ms(16, 23, 15), Reminder.nextAt(ms(16, 21, 30), 21 * 60, zone, work))
        // After it, the next one is the 17th (also work), then back to 21:00 on the 18th.
        assertEquals(ms(17, 23, 15), Reminder.nextAt(ms(16, 23, 15), 21 * 60, zone, work))
        assertEquals(ms(18, 21, 0), Reminder.nextAt(ms(17, 23, 20), 21 * 60, zone, work))
        // From a day off, the next work day's reminder is at 23:15.
        assertEquals(ms(16, 23, 15), Reminder.nextAt(ms(15, 21, 5), 21 * 60, zone, work))
        // A reminder set later than 23:15 stays later.
        assertEquals(23 * 60 + 40, Reminder.minuteOn("2026-12-16", 23 * 60 + 40, work))
        assertEquals(21 * 60, Reminder.minuteOn("2026-12-18", 21 * 60, work))
    }
}
