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
