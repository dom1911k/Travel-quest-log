package io.github.dom1911k.japanquest.guard

import org.junit.Assert.assertEquals
import org.junit.Test

class IntervalsTest {
    private val min = 60_000L

    @Test
    fun pairsOnAndOffPerKey() {
        val t = listOf(
            Toggle(10 * min, "a", true),
            Toggle(12 * min, "b", true),
            Toggle(20 * min, "a", false),
            Toggle(25 * min, "b", false),
        )
        val spans = Intervals.fromToggles(t, 0, 60 * min, false)
        assertEquals(listOf(Span(10 * min, 25 * min)), spans)
        assertEquals(15 * min, Intervals.total(spans))
    }

    @Test
    fun stillOnCountsUntilNow() {
        val spans = Intervals.fromToggles(listOf(Toggle(50 * min, "a", true)), 0, 60 * min, false)
        assertEquals(10 * min, Intervals.total(spans))
    }

    @Test
    fun offFirstMeansOnSinceWindowStartOnlyWhenAsked() {
        val t = listOf(Toggle(5 * min, "fgs", false))
        assertEquals(5 * min, Intervals.total(Intervals.fromToggles(t, 0, 60 * min, true)))
        assertEquals(0L, Intervals.total(Intervals.fromToggles(t, 0, 60 * min, false)))
    }

    @Test
    fun repeatedOffIsIgnored() {
        val t = listOf(
            Toggle(10 * min, "a", true),
            Toggle(20 * min, "a", false),
            Toggle(21 * min, "a", false),
        )
        assertEquals(10 * min, Intervals.total(Intervals.fromToggles(t, 0, 60 * min, true)))
    }

    @Test
    fun resetClosesEverythingOpen() {
        val t = listOf(
            Toggle(10 * min, "old-session", true),
            Toggle(30 * min, Toggle.RESET, false),
            Toggle(30 * min, "new-session", false),
        )
        assertEquals(20 * min, Intervals.total(Intervals.fromToggles(t, 0, 60 * min, false)))
    }

    @Test
    fun clipsToWindow() {
        val t = listOf(Toggle(-10 * min, "a", true), Toggle(70 * min, "a", false))
        assertEquals(60 * min, Intervals.total(Intervals.fromToggles(t, 0, 60 * min, false)))
    }

    @Test
    fun unionAcrossSources() {
        val fgs = listOf(Span(0, 10 * min))
        val media = listOf(Span(5 * min, 18 * min))
        assertEquals(18 * min, Intervals.total(fgs + media))
    }
}
