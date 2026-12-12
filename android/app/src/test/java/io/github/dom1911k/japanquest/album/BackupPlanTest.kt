package io.github.dom1911k.japanquest.album

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class BackupPlanTest {
    private val zone = ZoneId.of("Asia/Tokyo")
    private fun ms(d: Int, h: Int, m: Int = 0) = ZonedDateTime.of(2026, 12, d, h, m, 0, 0, zone).toInstant().toEpochMilli()

    @Test
    fun onOpenAfterTwentyHours() {
        assertTrue(BackupPlan.dueOnOpen(0, ms(10, 9)))
        assertFalse(BackupPlan.dueOnOpen(ms(10, 9), ms(11, 4, 59)))
        assertTrue(BackupPlan.dueOnOpen(ms(10, 9), ms(11, 5)))
    }

    @Test
    fun fromTheAlarmOncePerGuardDay() {
        // Backed up on opening at 09:00: the 21:00 alarm the same day leaves it.
        assertFalse(BackupPlan.dueTonight(ms(10, 9), ms(10, 21), zone))
        // Last one yesterday evening: due tonight.
        assertTrue(BackupPlan.dueTonight(ms(9, 21), ms(10, 21), zone))
        // 02:00 still belongs to the day before (the guard day starts at 04:00).
        assertFalse(BackupPlan.dueTonight(ms(10, 21), ms(11, 2), zone))
        assertTrue(BackupPlan.dueTonight(0, ms(10, 21), zone))
    }

    @Test
    fun keepsTheNewestSeven() {
        val files = (1..10).map { BackupPlan.File(it.toLong(), "japan-quest-2026-12-%02d-2100.json".format(it), ms(it, 21)) }
        val gone = BackupPlan.toDelete(files.shuffled())
        assertEquals(listOf(3L, 2L, 1L), gone.map { it.id })
        assertEquals(emptyList<BackupPlan.File>(), BackupPlan.toDelete(files.take(7)))
    }

    @Test
    fun namesCarryDateAndTime() {
        assertEquals("japan-quest-2026-12-10-2102.json", BackupPlan.fileName(ms(10, 21, 2), zone))
        assertEquals("pre-photos-2026-12-10-2102.json", BackupPlan.fileName(ms(10, 21, 2), zone, BackupPlan.PRE_PHOTOS))
        assertEquals("pre-rhythms-2026-12-13-0727.json", BackupPlan.fileName(ms(13, 7, 27), zone, BackupPlan.PRE_RHYTHMS))
    }
}
