package io.github.dom1911k.japanquest.guard

/** A span of time [start, end) in epoch millis. */
data class Span(val start: Long, val end: Long) {
    val length: Long get() = end - start
}

/**
 * One on/off signal for one thing (an activity, a foreground service, a media session, a
 * notification). [key] tells the things apart. A toggle with key [RESET] and on=false closes
 * every open key: used when a listener (re)connects and re-logs the current state.
 */
data class Toggle(val t: Long, val key: String, val on: Boolean) {
    companion object {
        const val RESET = "*"
    }
}

/** Pure interval maths for sit detection and the diagnostic screen. */
object Intervals {

    /**
     * Turns on/off toggles into spans clipped to [from, to].
     * [offWithoutOnMeansOnSinceFrom]: if the first thing seen for a key is "off", it was already
     * on when the window started (true for usage events queried from [from]; false for our own
     * logs, which always record the starting state explicitly).
     */
    fun fromToggles(
        toggles: List<Toggle>,
        from: Long,
        to: Long,
        offWithoutOnMeansOnSinceFrom: Boolean,
    ): List<Span> {
        val open = HashMap<String, Long>()
        val seen = HashSet<String>()
        val spans = ArrayList<Span>()
        for (tg in toggles.sortedBy { it.t }) {
            if (tg.t > to) break
            if (tg.key == Toggle.RESET) {
                for ((_, start) in open) spans += Span(start, tg.t)
                open.clear()
                continue
            }
            val firstForKey = seen.add(tg.key)
            if (tg.on) {
                if (tg.key !in open) open[tg.key] = tg.t
            } else {
                val start = open.remove(tg.key)
                if (start != null) spans += Span(start, tg.t)
                else if (firstForKey && offWithoutOnMeansOnSinceFrom) spans += Span(from, tg.t)
            }
        }
        for ((_, start) in open) spans += Span(start, to)
        return union(clip(spans, from, to))
    }

    fun clip(spans: List<Span>, from: Long, to: Long): List<Span> =
        spans.mapNotNull { s ->
            val a = maxOf(s.start, from)
            val b = minOf(s.end, to)
            if (b > a) Span(a, b) else null
        }

    /** Merges overlapping or touching spans. */
    fun union(spans: List<Span>): List<Span> {
        if (spans.isEmpty()) return emptyList()
        val sorted = spans.filter { it.end > it.start }.sortedBy { it.start }
        val out = ArrayList<Span>()
        for (s in sorted) {
            val last = out.lastOrNull()
            if (last != null && s.start <= last.end) {
                out[out.size - 1] = Span(last.start, maxOf(last.end, s.end))
            } else {
                out += s
            }
        }
        return out
    }

    fun total(spans: List<Span>): Long = union(spans).sumOf { it.length }
}
