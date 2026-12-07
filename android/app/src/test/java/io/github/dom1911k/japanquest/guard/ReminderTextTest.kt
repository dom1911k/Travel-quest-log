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
}
