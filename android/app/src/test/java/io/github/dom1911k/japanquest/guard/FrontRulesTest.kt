package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.FrontRules.Act
import io.github.dom1911k.japanquest.guard.FrontRules.Ev
import io.github.dom1911k.japanquest.guard.FrontRules.Facts
import io.github.dom1911k.japanquest.guard.FrontRules.Shown
import io.github.dom1911k.japanquest.guard.FrontRules.Verdict
import io.github.dom1911k.japanquest.guard.FrontRules.Where
import io.github.dom1911k.japanquest.guard.FrontRules.Win
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FrontRulesTest {
    private val own = "io.github.dom1911k.japanquest"
    private val chrome = "com.android.chrome"
    private val youtube = "com.google.android.youtube"
    private val maps = "com.google.android.apps.maps"
    private val launcher = "com.google.android.apps.nexuslauncher"
    private val gboard = "com.google.android.inputmethod.latin"
    private val now = 1_000_000L

    private val blocklist = setOf(chrome, youtube)
    private var unlocks = mapOf<String, Long>()
    private var tab: (String) -> Boolean = { false }

    private fun facts(front: String?, vararg shown: Shown, blockScreen: String? = null, split: Boolean = false) =
        Facts(front, shown.toList().ifEmpty { listOfNotNull(front?.let { Shown(it) }) }, split, own, gboard, blockScreen, now)

    private fun decide(f: Facts): Verdict =
        FrontRules.decide(f, { it in blocklist }, { unlocks[it] ?: 0L }, tab)

    // ---- The decision ----

    @Test
    fun aBlockedAppInFrontIsBlockedEveryTime() {
        assertEquals(Verdict(Act.BLOCK, chrome, Where.FRONT), decide(facts(chrome)))
        // The same answer however often it is asked: reopening from the icon, Recents or the swipe.
        repeat(5) { assertEquals(Act.BLOCK, decide(facts(chrome)).act) }
    }

    @Test
    fun otherAppsNeedNothing() {
        assertEquals(Act.NOTHING, decide(facts(maps)).act)
        assertEquals(Act.NOTHING, decide(facts(launcher)).act)
        assertEquals(Act.NOTHING, decide(facts(null, Shown(launcher))).act)
        assertEquals(Act.NOTHING, decide(facts(null)).act) // the lock screen: no app window
    }

    @Test
    fun ourOwnAppTheKeyboardAndSystemUiNeverCount() {
        assertEquals(Act.NOTHING, decide(facts(own)).act)
        assertEquals(Act.NOTHING, decide(facts(gboard)).act)
        assertEquals(Act.NOTHING, decide(facts(FrontRules.SYSTEM_UI)).act)
    }

    @Test
    fun theEveningWindowOrAPassAllowsUntilItEnds() {
        unlocks = mapOf(chrome to now + 60_000)
        assertEquals(Verdict(Act.ALLOW, chrome, Where.FRONT, now + 60_000), decide(facts(chrome)))
        // The moment the unlock ends, the same app in front is blocked.
        unlocks = mapOf(chrome to now)
        assertEquals(Act.BLOCK, decide(facts(chrome)).act)
        unlocks = mapOf(chrome to now - 1)
        assertEquals(Act.BLOCK, decide(facts(chrome)).act)
    }

    @Test
    fun whileTheBlockScreenIsUpTheFrontNeedsNothing() {
        assertEquals(Act.NOTHING, decide(facts(own, blockScreen = chrome)).act)
        // A stale front from the events while the block screen shows doesn't relaunch it either.
        assertEquals(Act.NOTHING, decide(facts(chrome, Shown(own), blockScreen = chrome)).act)
        // Nor does the blocked app's window still drawn while the block screen opens over it.
        assertEquals(Act.NOTHING, decide(facts(own, Shown(own), Shown(chrome), blockScreen = chrome)).act)
    }

    @Test
    fun aCustomTabShowingJpdbMayStay() {
        val domains = setOf("jpdb.io")
        tab = { FrontRules.tabMayStay(isTab = true, host = "jpdb.io", domains = domains, openForMs = 60_000) }
        assertEquals(Verdict(Act.ALLOW, chrome, Where.FRONT, 0L), decide(facts(chrome)))
        tab = { FrontRules.tabMayStay(isTab = true, host = "accounts.google.com", domains = domains, openForMs = 60_000) }
        assertEquals(Act.ALLOW, decide(facts(chrome)).act)
        tab = { FrontRules.tabMayStay(isTab = true, host = "www.youtube.com", domains = domains, openForMs = 60_000) }
        assertEquals(Act.BLOCK, decide(facts(chrome)).act)
        // Chrome itself (not a Custom Tab) on jpdb is still Chrome.
        tab = { FrontRules.tabMayStay(isTab = false, host = "jpdb.io", domains = domains, openForMs = 60_000) }
        assertEquals(Act.BLOCK, decide(facts(chrome)).act)
    }

    @Test
    fun aSignInDialogOverTheJpdbTabDoesntBlockIt() {
        val gms = "com.google.android.gms"
        tab = { it == chrome }
        assertEquals(Act.ALLOW, decide(facts(gms, Shown(gms), Shown(chrome))).act)
        // Plain Chrome behind the same dialog is still blocked.
        tab = { false }
        assertEquals(Verdict(Act.BLOCK, chrome, Where.SPLIT), decide(facts(gms, Shown(gms), Shown(chrome))))
    }

    @Test
    fun theJpdbTabIsKnownAgainWhenItComesBackWithoutAWindowEvent() {
        val tabCls = "org.chromium.chrome.browser.customtabs.CustomTabActivity"
        val chromeCls = "org.chromium.chrome.browser.ChromeTabbedActivity"
        // Back from Recents or its icon: no window event, but the usage events have the resume.
        assertEquals(tabCls, FrontRules.activityNow(listOf(Ev(5, chrome, tabCls, FrontRules.RESUMED)), chrome, known = null))
        assertEquals(tabCls, FrontRules.activityNow(listOf(Ev(5, chrome, tabCls, FrontRules.RESUMED)), chrome, known = chromeCls))
        // Nothing recent: the last one known.
        assertEquals(tabCls, FrontRules.activityNow(emptyList(), chrome, known = tabCls))
        assertNull(FrontRules.activityNow(emptyList(), chrome, known = null))
        // A dialog over it only paused it: still the tab.
        assertEquals(
            tabCls,
            FrontRules.activityNow(listOf(Ev(5, chrome, tabCls, FrontRules.RESUMED), Ev(6, chrome, tabCls, FrontRules.PAUSED)), chrome, known = null),
        )
        // Chrome itself opened after the tab: Chrome, not the tab.
        assertEquals(
            chromeCls,
            FrontRules.activityNow(
                listOf(Ev(5, chrome, tabCls, FrontRules.RESUMED), Ev(6, chrome, tabCls, FrontRules.PAUSED), Ev(7, chrome, chromeCls, FrontRules.RESUMED)),
                chrome,
                known = tabCls,
            ),
        )
        // A window event newer than the usage record wins ("Open jpdb" just after Chrome was blocked).
        assertEquals(tabCls, FrontRules.activityNow(listOf(Ev(5, chrome, chromeCls, FrontRules.RESUMED)), chrome, known = tabCls, knownAt = 8))
        assertEquals(chromeCls, FrontRules.activityNow(listOf(Ev(9, chrome, chromeCls, FrontRules.RESUMED)), chrome, known = tabCls, knownAt = 8))
        // Other apps' events don't count.
        assertEquals(tabCls, FrontRules.activityNow(listOf(Ev(9, launcher, "Home", FrontRules.RESUMED)), chrome, known = tabCls))
    }

    @Test
    fun aCustomTabWithoutItsToolbarYetGetsThreeSeconds() {
        assertTrue(FrontRules.tabMayStay(true, null, setOf("jpdb.io"), 2_999))
        assertFalse(FrontRules.tabMayStay(true, null, setOf("jpdb.io"), 3_000))
    }

    @Test
    fun aBlockedAppInSplitScreenIsBlockedWhicheverHalfHasFocus() {
        assertEquals(Verdict(Act.BLOCK, chrome, Where.SPLIT), decide(facts(maps, Shown(maps), Shown(chrome), split = true)))
        assertEquals(Verdict(Act.BLOCK, chrome, Where.SPLIT), decide(facts(chrome, Shown(chrome), Shown(maps), split = true)))
        // Two allowed apps side by side: nothing.
        assertEquals(Act.NOTHING, decide(facts(maps, Shown(maps), Shown(launcher), split = true)).act)
        // Chrome visible behind another app's popup (a share sheet) still counts.
        assertEquals(Act.BLOCK, decide(facts(maps, Shown(maps), Shown(chrome))).act)
        // Opening Chrome over the launcher (both drawn for a moment): an ordinary block, no split.
        assertEquals(Verdict(Act.BLOCK, chrome, Where.FRONT), decide(facts(chrome, Shown(chrome), Shown(launcher))))
    }

    @Test
    fun aBlockedVideoInPictureInPictureIsBlocked() {
        assertEquals(Verdict(Act.BLOCK, youtube, Where.PIP), decide(facts(launcher, Shown(launcher), Shown(youtube, pip = true))))
        // Over our own app, and even over the block screen.
        assertEquals(Verdict(Act.BLOCK, chrome, Where.PIP), decide(facts(own, Shown(own), Shown(chrome, pip = true))))
        assertEquals(Act.BLOCK, decide(facts(own, Shown(own), Shown(chrome, pip = true), blockScreen = youtube)).act)
        // Unlocked: allowed.
        unlocks = mapOf(youtube to now + 5_000)
        assertEquals(Act.ALLOW, decide(facts(launcher, Shown(launcher), Shown(youtube, pip = true))).act)
    }

    @Test
    fun theFirstLockedAppWinsAndAllowLooksAgainAtTheEarliestEnd() {
        unlocks = mapOf(chrome to now + 9_000, youtube to now + 3_000)
        val v = decide(facts(chrome, Shown(chrome), Shown(youtube, pip = true)))
        assertEquals(Act.ALLOW, v.act)
        assertEquals(now + 3_000, v.until)
        unlocks = mapOf(chrome to now + 9_000)
        assertEquals(Verdict(Act.BLOCK, youtube, Where.PIP), decide(facts(chrome, Shown(chrome), Shown(youtube, pip = true))))
    }

    // ---- Which app is in front: windows ----

    @Test
    fun theFocusedAppWindowIsInFront() {
        val f = FrontRules.fromWindows(
            listOf(
                Win(app = false, pkg = FrontRules.SYSTEM_UI, layer = 9),
                Win(app = false, pkg = gboard, layer = 8),
                Win(app = true, pkg = chrome, focused = true, active = true, layer = 2),
            ),
        )!!
        assertEquals(chrome, f.front())
        assertEquals(listOf(Shown(chrome)), f.shown)
    }

    @Test
    fun withoutFocusTheActiveThenTheTopAppWindowIsInFront() {
        assertEquals(maps, FrontRules.fromWindows(listOf(Win(true, chrome, layer = 5), Win(true, maps, active = true, layer = 1)))!!.front())
        assertEquals(chrome, FrontRules.fromWindows(listOf(Win(true, maps, layer = 1), Win(true, chrome, layer = 5)))!!.front())
    }

    @Test
    fun splitScreenAndPictureInPictureAreShown() {
        val f = FrontRules.fromWindows(
            listOf(
                Win(true, youtube, pip = true, layer = 9),
                Win(true, maps, focused = true, layer = 3),
                Win(true, chrome, layer = 2),
                Win(false, null, layer = 4, divider = true),
            ),
        )!!
        assertEquals(maps, f.front())
        assertTrue(f.split)
        assertFalse(FrontRules.fromWindows(listOf(Win(true, chrome, focused = true), Win(true, launcher)))!!.split)
        assertEquals(listOf(Shown(youtube, pip = true), Shown(maps), Shown(chrome)), f.shown)
    }

    @Test
    fun aPictureInPictureWindowIsNeverInFront() {
        val f = FrontRules.fromWindows(listOf(Win(true, youtube, focused = true, pip = true, layer = 9), Win(true, launcher, layer = 1)))!!
        assertEquals(launcher, f.front())
    }

    @Test
    fun noAppWindowMeansNoAnswer() {
        assertNull(FrontRules.fromWindows(emptyList()))
        assertNull(FrontRules.fromWindows(listOf(Win(false, FrontRules.SYSTEM_UI, focused = true))))
        assertNull(FrontRules.fromWindows(listOf(Win(true, null, focused = true))))
    }

    // ---- Which app is in front: usage events (the fallback) ----

    @Test
    fun theLatestResumedActivityNotPausedSinceIsInFront() {
        val f = FrontRules.fromUsage(
            listOf(
                Ev(1, chrome, "Main", FrontRules.RESUMED),
                Ev(2, chrome, "Main", FrontRules.PAUSED),
                Ev(3, launcher, "Home", FrontRules.RESUMED),
                Ev(4, launcher, "Home", FrontRules.PAUSED),
                Ev(5, chrome, "Main", FrontRules.RESUMED), // reopened: no window event, but a usage event
            ),
        )!!
        assertEquals(chrome, f.pkg)
        assertEquals("Main", f.cls)
    }

    @Test
    fun aPausedOrStoppedActivityIsNotInFront() {
        val f = FrontRules.fromUsage(
            listOf(
                Ev(1, launcher, "Home", FrontRules.RESUMED),
                Ev(2, chrome, "Main", FrontRules.RESUMED),
                Ev(3, chrome, "Main", FrontRules.STOPPED),
            ),
        )!!
        assertEquals(launcher, f.pkg)
        assertNull(FrontRules.fromUsage(listOf(Ev(1, chrome, "Main", FrontRules.PAUSED))))
        assertNull(FrontRules.fromUsage(emptyList()))
    }

    @Test
    fun eventsAreReadInTimeOrder() {
        val f = FrontRules.fromUsage(
            listOf(
                Ev(9, chrome, "Main", FrontRules.RESUMED),
                Ev(5, launcher, "Home", FrontRules.RESUMED),
                Ev(7, launcher, "Home", FrontRules.PAUSED),
            ),
        )!!
        assertEquals(chrome, f.pkg)
    }

    private fun FrontRules.Front.front() = pkg
}
