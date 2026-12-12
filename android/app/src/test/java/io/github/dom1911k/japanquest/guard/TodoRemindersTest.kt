package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.ReminderText.State
import io.github.dom1911k.japanquest.guard.ReminderText.TodoItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class TodoRemindersTest {
    private val tokyo = ZoneId.of("Asia/Tokyo")
    private fun ms(d: Int, h: Int, m: Int, zone: ZoneId = tokyo) = ZonedDateTime.of(2026, 12, d, h, m, 0, 0, zone).toInstant().toEpochMilli()
    private val pillDays = listOf("2026-12-10", "2026-12-12", "2026-12-14")

    @Test
    fun goesOffOnDueDaysAtItsTime() {
        assertEquals(ms(10, 8, 0), TodoReminders.nextAt(ms(10, 7, 0), tokyo, 8 * 60, pillDays, null))
        // Past today's time: the next due day.
        assertEquals(ms(12, 8, 0), TodoReminders.nextAt(ms(10, 9, 0), tokyo, 8 * 60, pillDays, null))
    }

    @Test
    fun skipsTheDayItIsTicked() {
        assertEquals(ms(12, 8, 0), TodoReminders.nextAt(ms(10, 7, 0), tokyo, 8 * 60, pillDays, "2026-12-10"))
        assertNull(TodoReminders.nextAt(ms(15, 7, 0), tokyo, 8 * 60, pillDays, null))
    }

    @Test
    fun aTimeBefore4BelongsToTheGuardDay() {
        // 01:30 on the guard day of Dec 10 is the night after, Dec 11.
        assertEquals(ms(11, 1, 30), TodoReminders.nextAt(ms(10, 23, 0), tokyo, 90, pillDays, null))
    }

    @Test
    fun aroundTheDayBoundaryInEveryZone() {
        val berlin = ZoneId.of("Europe/Berlin")
        // Every 2 days, due on the guard days of the 12th and 14th (the 13th was ticked early), at 08:00 and at 00:30.
        val due = listOf("2026-12-12", "2026-12-14")
        for (zone in listOf(tokyo, berlin)) {
            // 00:30 on the 13th is still the 12th's guard day: an 08:00 reminder for the 12th is gone, the next is the 14th's.
            assertEquals("$zone", ms(14, 8, 0, zone), TodoReminders.nextAt(ms(13, 0, 30, zone), zone, 8 * 60, due, null))
            // A 00:30 reminder for the 12th's guard day goes off on the night after, at 00:30 on the 13th.
            assertEquals("$zone", ms(13, 0, 30, zone), TodoReminders.nextAt(ms(12, 23, 59, zone), zone, 30, due, null))
            // 03:59 on the 13th: the 12th's 00:30 has passed; the 14th's falls on the 15th at 00:30.
            assertEquals("$zone", ms(15, 0, 30, zone), TodoReminders.nextAt(ms(13, 3, 59, zone), zone, 30, due, null))
            // 04:00 on the 14th: today's 08:00 is still ahead, unless it's ticked.
            assertEquals("$zone", ms(14, 8, 0, zone), TodoReminders.nextAt(ms(14, 4, 0, zone), zone, 8 * 60, due, null))
            assertNull("$zone", TodoReminders.nextAt(ms(14, 4, 0, zone), zone, 8 * 60, due, "2026-12-14"))
            // 23:59 on the 14th: a 23:59 reminder that day has just gone.
            assertNull("$zone", TodoReminders.nextAt(ms(14, 23, 59, zone), zone, 23 * 60 + 59, due, null))
        }
    }

    @Test
    fun followsTheTimeZoneOfThePhone() {
        val berlin = ZoneId.of("Europe/Berlin")
        assertEquals(ms(10, 8, 0, berlin), TodoReminders.nextAt(ms(10, 7, 0, berlin), berlin, 8 * 60, pillDays, null))
    }

    @Test
    fun theEveningReminderListsOpenDueToDos() {
        val todos = listOf(
            TodoItem("journal", "1 journal page", setOf("2026-12-15", "2026-12-16"), done = false),
            TodoItem("pill", "Pill", setOf("2026-12-16"), done = false),
            TodoItem("moved", "Moved 15 min", setOf("2026-12-15"), done = true),
        )
        val s = State("2026-12-15", picked = true, todos = todos)
        assertEquals("1 journal page", ReminderText.build(s, "2026-12-15"))
        // The next day, without the app opened: the due days still say what's open, and no tick counts.
        assertEquals("1 journal page · Pill", ReminderText.build(s, "2026-12-16"))
        assertNull(ReminderText.build(s.copy(todos = todos.map { it.copy(done = true) }), "2026-12-15"))
    }
}
