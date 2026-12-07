package io.github.dom1911k.japanquest.guard

/** One UsageStatsManager event (only the fields the detector needs). */
data class UsageRow(val t: Long, val pkg: String, val cls: String, val type: Int)

/** A media-session playback state change from our own log. [reset] = listener (re)connected. */
data class MediaRow(val t: Long, val pkg: String, val key: String, val playing: Boolean, val reset: Boolean = false)

/** A meditation-app notification event from our own log. [showing] = an FGS/media notification is up. */
data class NotifRow(val t: Long, val pkg: String, val key: String, val showing: Boolean, val reset: Boolean = false)

/**
 * Turns the raw signals into "time the meditation app was active". Measured on the Pixel 9
 * (milestone 0): Insight Timer runs a foreground service and a PLAYING media session for exactly
 * the length of a sit, even with the screen off; AudioDharma only shows foreground time.
 * A sit counts when the union of all signals across the meditation apps reaches the threshold.
 */
object SitDetector {
    const val ACTIVITY_RESUMED = 1
    const val ACTIVITY_PAUSED = 2
    const val ACTIVITY_STOPPED = 23
    const val FGS_START = 19
    const val FGS_STOP = 20

    fun foreground(usage: List<UsageRow>, pkg: String, from: Long, to: Long): List<Span> =
        Intervals.fromToggles(
            usage.filter { it.pkg == pkg && it.type in setOf(ACTIVITY_RESUMED, ACTIVITY_PAUSED, ACTIVITY_STOPPED) }
                .map { Toggle(it.t, it.cls, it.type == ACTIVITY_RESUMED) },
            from, to, true,
        )

    fun fgService(usage: List<UsageRow>, pkg: String, from: Long, to: Long): List<Span> =
        Intervals.fromToggles(
            usage.filter { it.pkg == pkg && it.type in setOf(FGS_START, FGS_STOP) }
                .map { Toggle(it.t, it.cls, it.type == FGS_START) },
            from, to, true,
        )

    fun mediaPlaying(media: List<MediaRow>, pkg: String, from: Long, to: Long): List<Span> =
        Intervals.fromToggles(
            media.filter { it.reset || it.pkg == pkg }.map {
                if (it.reset) Toggle(it.t, Toggle.RESET, false) else Toggle(it.t, it.key, it.playing)
            },
            from, to, false,
        )

    fun notifShowing(notif: List<NotifRow>, pkg: String, from: Long, to: Long): List<Span> =
        Intervals.fromToggles(
            notif.filter { it.reset || it.pkg == pkg }.map {
                if (it.reset) Toggle(it.t, Toggle.RESET, false) else Toggle(it.t, it.key, it.showing)
            },
            from, to, false,
        )

    /** All signals of one app, merged. */
    fun activeSpans(usage: List<UsageRow>, media: List<MediaRow>, notif: List<NotifRow>, pkg: String, from: Long, to: Long): List<Span> =
        Intervals.union(
            foreground(usage, pkg, from, to) + fgService(usage, pkg, from, to) +
                mediaPlaying(media, pkg, from, to) + notifShowing(notif, pkg, from, to),
        )

    /** Total active time across all meditation apps (overlaps counted once). */
    fun activeMs(usage: List<UsageRow>, media: List<MediaRow>, notif: List<NotifRow>, pkgs: Set<String>, from: Long, to: Long): Long =
        Intervals.total(pkgs.flatMap { activeSpans(usage, media, notif, it, from, to) })
}
