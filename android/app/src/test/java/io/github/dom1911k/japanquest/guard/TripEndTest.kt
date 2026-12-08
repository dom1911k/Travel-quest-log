package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.ChangeRules.Change
import io.github.dom1911k.japanquest.guard.ChangeRules.Kind
import io.github.dom1911k.japanquest.guard.ChangeRules.Pending
import io.github.dom1911k.japanquest.guard.ChangeRules.Rules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class TripEndTest {
    private val tokyo = ZoneId.of("Asia/Tokyo")
    private fun ms(y: Int, mo: Int, d: Int, h: Int, m: Int, zone: ZoneId = tokyo) = ZonedDateTime.of(y, mo, d, h, m, 0, 0, zone).toInstant().toEpochMilli()
    private val rules = Rules(setOf("com.a"), setOf("med"), setOf("jpdb.io"), 18 * 60, 15, 15, ChangeRules.PHONE, tripEnd = "2027-01-11")

    @Test
    fun canEndFrom4OnTheLastDayInThePhonesZone() {
        assertFalse(TripEnd.eligible("2027-01-11", ms(2027, 1, 11, 3, 59), tokyo))
        assertTrue(TripEnd.eligible("2027-01-11", ms(2027, 1, 11, 4, 0), tokyo))
        assertTrue(TripEnd.eligible("2027-01-11", ms(2027, 1, 14, 12, 0), tokyo))
        assertFalse(TripEnd.eligible("2027-01-11", ms(2027, 1, 10, 23, 0), tokyo))
        // The same moment that's 04:00 in Tokyo is still the evening before in Berlin.
        val berlin = ZoneId.of("Europe/Berlin")
        assertFalse(TripEnd.eligible("2027-01-11", ms(2027, 1, 11, 4, 0), berlin))
        assertTrue(TripEnd.eligible("2027-01-11", ms(2027, 1, 11, 4, 0, berlin), berlin))
        // No end date: never.
        assertFalse(TripEnd.eligible("", ms(2027, 6, 1, 12, 0), tokyo))
    }

    @Test
    fun aLaterEndIsInstantAnEarlierOneWaits24Hours() {
        val (later, delayedLater) = ChangeRules.split(rules, rules.copy(tripEnd = "2027-01-20"))
        assertEquals("2027-01-20", later.tripEnd)
        assertTrue(delayedLater.isEmpty())

        val (earlier, delayedEarlier) = ChangeRules.split(rules, rules.copy(tripEnd = "2027-01-05"))
        assertEquals("2027-01-11", earlier.tripEnd)
        assertEquals(listOf(Change(Kind.TRIP_END, listOf("2027-01-05"))), delayedEarlier)
        assertEquals("2027-01-05", ChangeRules.apply(earlier, delayedEarlier.single()).tripEnd)

        // No end at all is the strictest; a first date after none is looser.
        assertEquals("", ChangeRules.split(rules, rules.copy(tripEnd = "")).first.tripEnd)
        val none = rules.copy(tripEnd = "")
        assertEquals(listOf(Change(Kind.TRIP_END, listOf("2027-01-11"))), ChangeRules.split(none, rules).second)
    }

    @Test
    fun anEarlierEndStillWaitingIsDroppedWhenALaterOneIsAskedFor() {
        val waiting = listOf(Pending("p", Change(Kind.TRIP_END, listOf("2027-01-05")), 0, ChangeRules.DELAY_MS))
        val kept = ChangeRules.reconcile(waiting, rules.copy(tripEnd = "2027-01-20"), emptyList(), 1) { "n" }
        assertTrue(kept.isEmpty())
    }

    @Test
    fun endingReleasesEverythingAndKeepsNothingWaiting() {
        assertNull(TripEnd.end("2027-01-11", alreadyEnded = false, nowMs = ms(2027, 1, 11, 3, 0), zone = tokyo))
        val r = TripEnd.end("2027-01-11", alreadyEnded = false, nowMs = ms(2027, 1, 11, 9, 0), zone = tokyo)!!
        assertTrue(r.ended)
        assertTrue(r.release)
        assertTrue(r.pending.isEmpty())
        // Twice: nothing more to release.
        assertFalse(TripEnd.end("2027-01-11", alreadyEnded = true, nowMs = ms(2027, 1, 12, 9, 0), zone = tokyo)!!.release)
    }

    @Test
    fun theNotificationComesAt9OnTheLastDayOrSoonAfterIfThatPassed() {
        assertEquals(ms(2027, 1, 11, 9, 0), TripEnd.noticeAt("2027-01-11", ms(2027, 1, 10, 20, 0), tokyo))
        assertEquals(ms(2027, 1, 11, 10, 1), TripEnd.noticeAt("2027-01-11", ms(2027, 1, 11, 10, 0), tokyo))
    }
}
