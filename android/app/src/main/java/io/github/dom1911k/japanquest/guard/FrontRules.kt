package io.github.dom1911k.japanquest.guard

/**
 * Which app is in front, and what the guard does about it. Pure, so it can be unit-tested; the
 * accessibility service feeds it what Android reports (windows on screen, or usage events).
 */
object FrontRules {
    const val SYSTEM_UI = "com.android.systemui"

    // UsageEvents.Event types (stable since API 29).
    const val RESUMED = 1
    const val PAUSED = 2
    const val STOPPED = 23

    /**
     * One window on screen. `app` is AccessibilityWindowInfo.TYPE_APPLICATION, `divider` is
     * TYPE_SPLIT_SCREEN_DIVIDER (only there in split screen).
     */
    data class Win(
        val app: Boolean,
        val pkg: String?,
        val focused: Boolean = false,
        val active: Boolean = false,
        val pip: Boolean = false,
        val layer: Int = 0,
        val divider: Boolean = false,
    )

    /** An app with a window on screen. */
    data class Shown(val pkg: String, val pip: Boolean = false)

    /**
     * The app in front (null if none, e.g. the lock screen), every app with a window on screen
     * (the front app included: split screen and picture-in-picture add more), and the front
     * activity's class when the source knows it. `split`: split screen is on.
     */
    data class Front(val pkg: String?, val shown: List<Shown>, val cls: String? = null, val split: Boolean = false)

    /** A usage event: ACTIVITY_RESUMED, ACTIVITY_PAUSED or ACTIVITY_STOPPED. */
    data class Ev(val t: Long, val pkg: String, val cls: String?, val type: Int)

    /**
     * From the windows on screen: the focused app window, else the active one, else the top one.
     * A picture-in-picture window is never "in front", but it is shown.
     */
    fun fromWindows(wins: List<Win>): Front? {
        val apps = wins.filter { it.app && !it.pkg.isNullOrEmpty() }
        if (apps.isEmpty()) return null
        val main = apps.filter { !it.pip }
        val front = main.firstOrNull { it.focused }
            ?: main.firstOrNull { it.active }
            ?: main.maxByOrNull { it.layer }
        val shown = apps.sortedByDescending { it.layer }.map { Shown(it.pkg!!, it.pip) }.distinct()
        return Front(front?.pkg, shown, split = wins.any { it.divider })
    }

    /**
     * From recent usage events: the latest activity resumed and not paused or stopped since.
     * Null if nothing changed in the period asked for.
     */
    fun fromUsage(events: List<Ev>): Front? {
        val open = LinkedHashMap<Pair<String, String?>, Long>()
        for (e in events.sortedBy { it.t }) {
            val key = e.pkg to e.cls
            when (e.type) {
                RESUMED -> {
                    open.remove(key)
                    open[key] = e.t
                }
                PAUSED, STOPPED -> open.remove(key)
            }
        }
        val (key, _) = open.entries.maxByOrNull { it.value }?.toPair() ?: return null
        return Front(key.first, listOf(Shown(key.first)), key.second)
    }

    /**
     * The activity an app shows now: its latest one resumed in the recent usage events (paused
     * since or not: a dialog from another app on top only pauses it), unless the one last known
     * (from a window event at `knownAt`) is newer. Usage events are recorded even when an app comes
     * back without any window event.
     */
    fun activityNow(recent: List<Ev>, pkg: String, known: String?, knownAt: Long = 0L): String? =
        recent.filter { it.pkg == pkg && it.type == RESUMED && it.t > knownAt }.maxByOrNull { it.t }?.cls ?: known

    enum class Act { NOTHING, ALLOW, BLOCK }

    /** Where the blocked app is: in front, beside another app in split screen, or picture-in-picture. */
    enum class Where { FRONT, SPLIT, PIP }

    /** BLOCK: show the block screen for `pkg`. ALLOW: `pkg` is unlocked until `until` (0: a Custom Tab, look again soon). */
    data class Verdict(val act: Act, val pkg: String? = null, val where: Where = Where.FRONT, val until: Long = 0L)

    data class Facts(
        val front: String?,
        val shown: List<Shown>,
        /** Split screen is on: the block screen must not open into one half of it. */
        val split: Boolean,
        val own: String,
        val ime: String?,
        /** BlockActivity.visibleFor: the block screen is up (for this app). */
        val blockScreenFor: String?,
        val now: Long,
    )

    /**
     * What to do about the apps on screen. A blocked app with any visible window counts, not only the
     * one in front. Our own app, the keyboard and SystemUI never count. While the block screen is up,
     * only a blocked video still playing in picture-in-picture over it needs anything.
     *
     * @param blocked whether a package is on the blocklist
     * @param unlockedUntil until when the evening window or a pass unlocks it (≤ now: locked)
     * @param tabMayStay whether the app's window is a Custom Tab showing an allowed site (jpdb)
     */
    fun decide(
        f: Facts,
        blocked: (String) -> Boolean,
        unlockedUntil: (String) -> Long,
        tabMayStay: (String) -> Boolean,
    ): Verdict {
        fun ignored(p: String?) = p.isNullOrEmpty() || p == f.own || p == f.ime || p == SYSTEM_UI
        class Candidate(val pkg: String, val where: Where, val front: Boolean)
        val candidates = ArrayList<Candidate>()
        if (f.blockScreenFor == null && !ignored(f.front)) {
            candidates += Candidate(f.front!!, if (f.split) Where.SPLIT else Where.FRONT, front = true)
        }
        for (s in f.shown) {
            if (ignored(s.pkg) || s.pkg == f.front) continue
            if (f.blockScreenFor != null && !s.pip) continue
            if (candidates.any { it.pkg == s.pkg }) continue
            candidates += Candidate(s.pkg, if (s.pip) Where.PIP else Where.SPLIT, front = false)
        }
        var allow: Verdict? = null
        for (c in candidates) {
            if (!blocked(c.pkg)) continue
            val until = unlockedUntil(c.pkg)
            if (until > f.now) {
                // The earliest unlock to end decides when to look again.
                if (allow == null || until < allow.until) allow = Verdict(Act.ALLOW, c.pkg, c.where, until)
                continue
            }
            // A Custom Tab on jpdb may stay, also with another app's dialog over it (Google sign-in).
            if (c.where != Where.PIP && tabMayStay(c.pkg)) {
                if (allow == null) allow = Verdict(Act.ALLOW, c.pkg, c.where, 0L)
                continue
            }
            return Verdict(Act.BLOCK, c.pkg, c.where)
        }
        return allow ?: Verdict(Act.NOTHING)
    }

    /**
     * A Chrome Custom Tab (jpdb's own icon opens one) may stay while its toolbar shows an allowed
     * site or Google's sign-in. Unknown (toolbar not drawn yet) gets 3 seconds.
     */
    fun tabMayStay(isTab: Boolean, host: String?, domains: Set<String>, openForMs: Long): Boolean = when {
        !isTab -> false
        host != null -> WebHosts.allowed(host, domains)
        else -> openForMs < 3000
    }
}
