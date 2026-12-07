package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.ChangeRules.Change
import io.github.dom1911k.japanquest.guard.ChangeRules.Kind
import io.github.dom1911k.japanquest.guard.ChangeRules.Pending
import io.github.dom1911k.japanquest.guard.ChangeRules.Rules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ChangeRulesTest {
    private val base = Rules(
        blocked = setOf("chrome", "youtube"),
        meditation = setOf("insight"),
        domains = setOf("jpdb.io"),
        eveningStartMin = 18 * 60,
        windowMinutes = 15,
        sitThresholdMin = 15,
        profile = ChangeRules.PHONE,
    )
    private val day = ChangeRules.DELAY_MS
    private var n = 0
    private val id = { "p${n++}" }

    @Test
    fun stricterChangesApplyAtOnce() {
        val (now, delayed) = ChangeRules.split(
            base,
            base.copy(
                blocked = base.blocked + "reddit",
                meditation = emptySet(),
                eveningStartMin = 19 * 60,
                windowMinutes = 10,
                sitThresholdMin = 20,
                profile = ChangeRules.STRICT,
            ),
        )
        assertTrue(delayed.isEmpty())
        assertEquals(setOf("chrome", "youtube", "reddit"), now.blocked)
        assertEquals(19 * 60, now.eveningStartMin)
        assertEquals(10, now.windowMinutes)
        assertEquals(20, now.sitThresholdMin)
        assertEquals(ChangeRules.STRICT, now.profile)
    }

    @Test
    fun looserChangesWait() {
        val (now, delayed) = ChangeRules.split(
            base.copy(profile = ChangeRules.STRICT),
            base.copy(
                blocked = setOf("chrome"),
                meditation = setOf("insight", "youtube"),
                domains = setOf("jpdb.io", "reddit.com"),
                eveningStartMin = 17 * 60,
                windowMinutes = 30,
                sitThresholdMin = 10,
            ),
        )
        assertEquals(base.copy(profile = ChangeRules.STRICT), now)
        assertEquals(
            listOf(
                Change(Kind.UNBLOCK, listOf("youtube")),
                Change(Kind.ADD_MEDITATION, listOf("youtube")),
                Change(Kind.ADD_DOMAIN, listOf("reddit.com")),
                Change(Kind.EVENING_START, number = 17 * 60),
                Change(Kind.WINDOW_MINUTES, number = 30),
                Change(Kind.SIT_THRESHOLD, number = 10),
                Change(Kind.PROFILE, listOf(ChangeRules.PHONE)),
            ),
            delayed,
        )
    }

    @Test
    fun anEveningAfterMidnightIsLaterNotEarlier() {
        assertTrue(ChangeRules.split(base, base.copy(eveningStartMin = 60)).second.isEmpty()) // 01:00 is stricter
        assertEquals(1, ChangeRules.split(base.copy(eveningStartMin = 60), base.copy(eveningStartMin = 23 * 60)).second.size)
        assertEquals(1, ChangeRules.split(base, base.copy(eveningStartMin = 5 * 60)).second.size) // 05:00 is earlier
    }

    @Test
    fun blockingAgainCancelsAPendingUnblock() {
        val p = Pending("a", Change(Kind.UNBLOCK, listOf("youtube", "netflix")), 0, day)
        val left = ChangeRules.reconcile(listOf(p), base, emptyList(), 10, id) // youtube is blocked again
        assertEquals(listOf("netflix"), left.single().change.values)
        assertEquals(day, left.single().dueAt)
    }

    @Test
    fun waitingChangesKeepTheirClockAndNewOnesStartTheirOwn() {
        val p = Pending("a", Change(Kind.UNBLOCK, listOf("youtube")), 0, day)
        val next = base.copy(blocked = emptySet())
        val (_, delayed) = ChangeRules.split(base, next)
        val out = ChangeRules.reconcile(listOf(p), next, delayed, 1000, id)
        assertEquals(2, out.size)
        assertEquals(p, out[0])
        assertEquals(listOf("chrome"), out[1].change.values)
        assertEquals(1000 + day, out[1].dueAt)
    }

    @Test
    fun aNewNumberReplacesTheOldPendingOne() {
        val p = Pending("a", Change(Kind.WINDOW_MINUTES, number = 20), 0, day)
        val same = ChangeRules.reconcile(listOf(p), base.copy(windowMinutes = 20), listOf(Change(Kind.WINDOW_MINUTES, number = 20)), 500, id)
        assertEquals(listOf(p), same)
        val other = ChangeRules.reconcile(listOf(p), base.copy(windowMinutes = 30), listOf(Change(Kind.WINDOW_MINUTES, number = 30)), 500, id)
        assertEquals(30, other.single().change.number)
        assertEquals(500 + day, other.single().dueAt)
        val tighter = ChangeRules.reconcile(listOf(p), base.copy(windowMinutes = 10), emptyList(), 500, id)
        assertTrue(tighter.isEmpty())
    }

    @Test
    fun targetAppliesEverythingWaiting() {
        val pending = listOf(
            Pending("a", Change(Kind.UNBLOCK, listOf("youtube")), 0, day),
            Pending("b", Change(Kind.ADD_DOMAIN, listOf("example.org")), 0, day),
            Pending("c", Change(Kind.RELEASE), 0, day),
        )
        val t = ChangeRules.target(base, pending)
        assertEquals(setOf("chrome"), t.blocked)
        assertEquals(setOf("jpdb.io", "example.org"), t.domains)
        val (due, waiting) = ChangeRules.due(pending, day)
        assertEquals(3, due.size)
        assertTrue(waiting.isEmpty())
        assertTrue(ChangeRules.due(pending, day - 1).first.isEmpty())
    }
}
