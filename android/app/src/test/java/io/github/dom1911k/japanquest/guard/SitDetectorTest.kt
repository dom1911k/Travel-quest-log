package io.github.dom1911k.japanquest.guard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Synthetic event lists shaped like the real Pixel 9 report from milestone 0. */
class SitDetectorTest {
    private val min = 60_000L
    private val it = "com.spotlightsix.zentimerlite2"
    private val ad = "com.christopherminson.audiodharma"
    private val svc = "co.insight.insight_timer_prod_flutter.timer.player.TimerMediaSessionService"
    private val from = 0L
    private val to = 24 * 60 * min

    private fun at(h: Int, m: Int, s: Int = 0) = (h * 60L + m) * min + s * 1000L

    @Test
    fun insightTimerWithScreenLockedCountsThroughServiceAndMedia() {
        // Screen locked: activity stopped after 30 s, but the service and the media session keep going.
        val usage = listOf(
            UsageRow(at(18, 42, 13), it, "LauncherActivity", SitDetector.ACTIVITY_RESUMED),
            UsageRow(at(18, 42, 19), it, svc, SitDetector.FGS_START),
            UsageRow(at(18, 42, 45), it, "LauncherActivity", SitDetector.ACTIVITY_STOPPED),
            UsageRow(at(18, 59, 22), it, svc, SitDetector.FGS_STOP),
        )
        val media = listOf(
            MediaRow(at(18, 32), "", "", false, reset = true),
            MediaRow(at(18, 42, 20), it, "k", true),
            MediaRow(at(18, 59, 22), it, "k", false),
        )
        val ms = SitDetector.activeMs(usage, media, emptyList(), setOf(it, ad), from, to)
        assertEquals(at(18, 59, 22) - at(18, 42, 13), ms)
        assertTrue(ms >= 15 * min)
    }

    @Test
    fun audioDharmaForegroundOnly() {
        val usage = listOf(
            UsageRow(at(19, 0, 29), ad, ".MP3Controller", SitDetector.ACTIVITY_RESUMED),
            UsageRow(at(19, 7, 36), ad, ".MP3Controller", SitDetector.ACTIVITY_PAUSED),
            UsageRow(at(19, 7, 36), ad, ".MP3Controller", SitDetector.ACTIVITY_STOPPED),
        )
        val ms = SitDetector.activeMs(usage, emptyList(), emptyList(), setOf(it, ad), from, to)
        assertEquals(at(19, 7, 36) - at(19, 0, 29), ms)
    }

    @Test
    fun twoShortSessionsAddUpButOverlapsCountOnce() {
        val usage = listOf(
            UsageRow(at(7, 0), it, svc, SitDetector.FGS_START),
            UsageRow(at(7, 10), it, svc, SitDetector.FGS_STOP),
            UsageRow(at(12, 0), ad, ".MP3Controller", SitDetector.ACTIVITY_RESUMED),
            UsageRow(at(12, 6), ad, ".MP3Controller", SitDetector.ACTIVITY_PAUSED),
        )
        val notif = listOf(
            NotifRow(at(7, 0), it, "n", true),
            NotifRow(at(7, 10), it, "n", false),
        )
        assertEquals(16 * min, SitDetector.activeMs(usage, emptyList(), notif, setOf(it, ad), from, to))
    }

    @Test
    fun otherAppsDoNotCount() {
        val media = listOf(MediaRow(at(9, 0), "com.spotify.music", "s", true), MediaRow(at(10, 0), "com.spotify.music", "s", false))
        assertEquals(0L, SitDetector.activeMs(emptyList(), media, emptyList(), setOf(it, ad), from, to))
    }

    @Test
    fun serviceStartedBeforeTheResetCountsOnlyFromTheReset() {
        val usage = listOf(UsageRow(at(4, 20), it, svc, SitDetector.FGS_STOP))
        assertEquals(20 * min, SitDetector.activeMs(usage, emptyList(), emptyList(), setOf(it), at(4, 0), to))
    }
}
