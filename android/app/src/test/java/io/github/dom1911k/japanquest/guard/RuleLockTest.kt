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

class RuleLockTest {
    private val tokyo = ZoneId.of("Asia/Tokyo")
    private val berlin = ZoneId.of("Europe/Berlin")
    private fun ms(y: Int, mo: Int, d: Int, h: Int, m: Int, zone: ZoneId = tokyo) = ZonedDateTime.of(y, mo, d, h, m, 0, 0, zone).toInstant().toEpochMilli()
    private val rules = Rules(
        blocked = setOf("com.youtube", "com.chrome"),
        meditation = setOf("med"),
        domains = setOf("jpdb.io"),
        eveningStartMin = 18 * 60,
        windowMinutes = 15,
        sitThresholdMin = 15,
        profile = ChangeRules.STRICT,
        latestStartMin = 22 * 60 + 30,
        tripEnd = "2027-01-11",
    )

    @Test
    fun endsAt4AfterTheChosenDaysAndNeverAfterTheTripEnd() {
        // Monday 14 Dec, mid-morning: 7 days is Monday 21 Dec at 04:00.
        assertEquals(ms(2026, 12, 21, 4, 0), RuleLock.end(ms(2026, 12, 14, 10, 0), 7, "2027-01-11", tokyo))
        // 02:00 still belongs to the day before.
        assertEquals(ms(2026, 12, 21, 4, 0), RuleLock.end(ms(2026, 12, 15, 2, 0), 7, "2027-01-11", tokyo))
        assertEquals(ms(2026, 12, 17, 4, 0), RuleLock.end(ms(2026, 12, 14, 10, 0), 3, "2027-01-11", tokyo))
        // Capped at 04:00 on the trip end day.
        assertEquals(ms(2027, 1, 11, 4, 0), RuleLock.end(ms(2027, 1, 8, 9, 0), 7, "2027-01-11", tokyo))
        assertEquals(ms(2027, 1, 11, 4, 0), RuleLock.end(ms(2026, 12, 30, 9, 0), 14, "2027-01-11", tokyo))
        // Until the trip ends.
        assertEquals(ms(2027, 1, 11, 4, 0), RuleLock.end(ms(2026, 12, 14, 10, 0), null, "2027-01-11", tokyo))
        assertNull(RuleLock.end(ms(2026, 12, 14, 10, 0), null, "", tokyo))
        // No trip end: the chosen days alone.
        assertEquals(ms(2026, 12, 28, 4, 0), RuleLock.end(ms(2026, 12, 14, 10, 0), 14, "", tokyo))
        // On the trip end day itself nothing is left to lock.
        assertNull(RuleLock.end(ms(2027, 1, 11, 9, 0), 7, "2027-01-11", tokyo))
        assertNull(RuleLock.end(ms(2027, 1, 11, 9, 0), null, "2027-01-11", tokyo))
    }

    @Test
    fun expiresAt4InThePhonesZone() {
        val until = RuleLock.end(ms(2026, 12, 14, 10, 0), 7, "2027-01-11", tokyo)!!
        assertTrue(RuleLock.locked(until, ms(2026, 12, 21, 3, 59)))
        assertFalse(RuleLock.locked(until, ms(2026, 12, 21, 4, 0)))
        // Chosen in Berlin, the same lock ends at 04:00 Berlin time, eight hours later.
        val home = RuleLock.end(ms(2026, 12, 14, 10, 0, berlin), 7, "2027-01-11", berlin)!!
        assertEquals(ms(2026, 12, 21, 4, 0, berlin), home)
        assertEquals(8 * 3600_000L, home - until)
        assertFalse(RuleLock.locked(0L, ms(2026, 12, 14, 10, 0)))
        assertEquals("Mon, Dec 21 · 04:00", RuleLock.label(until, tokyo))
    }

    @Test
    fun refusesEveryLooseningKind() {
        val looser = mapOf(
            Kind.UNBLOCK to rules.copy(blocked = setOf("com.chrome")),
            Kind.WINDOW_MINUTES to rules.copy(windowMinutes = 30),
            Kind.EVENING_START to rules.copy(eveningStartMin = 17 * 60),
            Kind.LATEST_START to rules.copy(latestStartMin = 23 * 60),
            Kind.SIT_THRESHOLD to rules.copy(sitThresholdMin = 10),
            Kind.ADD_MEDITATION to rules.copy(meditation = setOf("med", "other")),
            Kind.ADD_DOMAIN to rules.copy(domains = setOf("jpdb.io", "example.com")),
            Kind.PROFILE to rules.copy(profile = ChangeRules.PHONE),
            Kind.TRIP_END to rules.copy(tripEnd = "2027-01-05"),
        )
        for ((kind, next) in looser) {
            assertEquals("$kind", listOf(kind), RuleLock.loosening(rules, next).map { it.kind })
        }
        // A mixed wish is refused as a whole while locked: it has a loosening in it.
        assertTrue(RuleLock.loosening(rules, rules.copy(windowMinutes = 10, sitThresholdMin = 10)).isNotEmpty())
    }

    @Test
    fun keepsStricterKindsInstant() {
        val stricter = listOf(
            rules.copy(blocked = rules.blocked + "com.tiktok"),
            rules.copy(windowMinutes = 10),
            rules.copy(eveningStartMin = 19 * 60),
            rules.copy(latestStartMin = 21 * 60),
            rules.copy(sitThresholdMin = 20),
            rules.copy(meditation = emptySet()),
            rules.copy(domains = emptySet()),
            rules.copy(tripEnd = "2027-01-20"),
            rules.copy(tripEnd = ""),
        )
        for (next in stricter) assertEquals(emptyList<Change>(), RuleLock.loosening(rules, next))
        val phone = rules.copy(profile = ChangeRules.PHONE)
        assertEquals(emptyList<Change>(), RuleLock.loosening(phone, phone.copy(profile = ChangeRules.STRICT)))
    }

    @Test
    fun startingCancelsEveryWaitingLoosening() {
        val now = ms(2026, 12, 14, 10, 0)
        val pending = listOf(
            Pending("a", Change(Kind.UNBLOCK, listOf("com.youtube")), now - 3600_000, now + 14 * 3600_000),
            Pending("b", Change(Kind.WINDOW_MINUTES, number = 30), now - 60_000, now + 23 * 3600_000),
            Pending("c", Change(Kind.RELEASE), now - 60_000, now + 23 * 3600_000),
        )
        val s = RuleLock.start(0L, ms(2026, 12, 21, 4, 0), pending, now)!!
        assertEquals(ms(2026, 12, 21, 4, 0), s.until)
        assertEquals(listOf("a", "b", "c"), s.cancelled.map { it.id })
    }

    @Test
    fun extendsButNeverShortens() {
        val now = ms(2026, 12, 14, 10, 0)
        val week = ms(2026, 12, 21, 4, 0)
        assertEquals(ms(2026, 12, 28, 4, 0), RuleLock.start(week, ms(2026, 12, 28, 4, 0), emptyList(), now)!!.until)
        assertNull(RuleLock.start(week, ms(2026, 12, 17, 4, 0), emptyList(), now))
        // The same end again changes nothing and is fine.
        assertEquals(week, RuleLock.start(week, week, emptyList(), now)!!.until)
        // Once a lock has run out, a shorter new one is a fresh lock.
        assertEquals(ms(2026, 12, 25, 4, 0), RuleLock.start(week, ms(2026, 12, 25, 4, 0), emptyList(), ms(2026, 12, 22, 9, 0))!!.until)
        // Never one that ends in the past.
        assertNull(RuleLock.start(0L, now - 1, emptyList(), now))
    }
}
