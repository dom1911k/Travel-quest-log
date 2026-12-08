package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native guard state. Lives in SharedPreferences (not the WebView's IndexedDB) because the
 * accessibility service and the block screen must work while the WebView is not running.
 */
class GuardPrefs(ctx: Context) {
    private val app = ctx.applicationContext
    private val prefs: SharedPreferences = app.getSharedPreferences("guard", Context.MODE_PRIVATE)

    // ---- Meditation apps ----

    /** Packages whose activity counts as a sit. Defaults: Insight Timer / AudioDharma if installed. */
    var meditationPackages: Set<String>
        get() = prefs.getStringSet(KEY_MED, null)?.toSet() ?: cachedDefaults(app)
        set(v) = prefs.edit().putStringSet(KEY_MED, v.toSet()).apply()

    val meditationIsDefault: Boolean get() = !prefs.contains(KEY_MED)

    // ---- Blocklist ----

    /** Blocked packages. Resolved from the installed apps on first use (see [Blocklist.defaults]). */
    var blocked: Set<String>
        get() {
            prefs.getStringSet(KEY_BLOCKED, null)?.let { return it.toSet() }
            val d = Blocklist.defaults(app)
            prefs.edit()
                .putStringSet(KEY_BLOCKED, d)
                .putStringSet(KEY_KNOWN_BROWSERS, Apps.browsers(app))
                .apply()
            return d
        }
        set(v) = prefs.edit().putStringSet(KEY_BLOCKED, v.toSet()).apply()

    /** Browsers already seen, so one you removed from the blocklist is not added back. */
    var knownBrowsers: Set<String>
        get() = prefs.getStringSet(KEY_KNOWN_BROWSERS, null)?.toSet() ?: emptySet()
        set(v) = prefs.edit().putStringSet(KEY_KNOWN_BROWSERS, v.toSet()).apply()

    // ---- Settings ----

    /** Evening window start, minutes after midnight. */
    var eveningStartMin: Int
        get() = prefs.getInt("evening_start_min", 18 * 60)
        set(v) = prefs.edit().putInt("evening_start_min", v.coerceIn(0, 24 * 60 - 1)).apply()

    var windowMinutes: Int
        get() = prefs.getInt("window_minutes", 15)
        set(v) = prefs.edit().putInt("window_minutes", v.coerceIn(1, 120)).apply()

    /** After this (minutes after midnight) the window can't be started until the next guard day. */
    var windowLatestStartMin: Int
        get() = prefs.getInt("window_latest_start_min", 22 * 60 + 30)
        set(v) = prefs.edit().putInt("window_latest_start_min", v.coerceIn(0, 24 * 60 - 1)).apply()

    var sitThresholdMin: Int
        get() = prefs.getInt("sit_threshold_min", 15)
        set(v) = prefs.edit().putInt("sit_threshold_min", v.coerceIn(1, 120)).apply()

    /** "Instead, maybe" on the block screen; an item can open an app that isn't blocked. */
    var instead: List<Instead>
        get() = prefs.getString("instead", null)?.let { parseInstead(it) } ?: DEFAULT_INSTEAD.map { Instead(it) }
        set(v) = prefs.edit().putString("instead", insteadJson(v).toString()).apply()

    // ---- Profile, allowed sites, escape protection ----

    /** "phone" (default) or "strict" (no window, no pass, all browsers blocked). */
    var profile: String
        get() = prefs.getString("profile", ChangeRules.PHONE) ?: ChangeRules.PHONE
        set(v) = prefs.edit().putString("profile", if (v == ChangeRules.STRICT) v else ChangeRules.PHONE).apply()

    val strict: Boolean get() = profile == ChangeRules.STRICT

    var profileChosen: Boolean
        get() = prefs.getBoolean("profile_chosen", false)
        set(v) = prefs.edit().putBoolean("profile_chosen", v).apply()

    /** Sites the in-app web screen may open (subdomains included). */
    var allowedDomains: Set<String>
        get() = prefs.getStringSet("allowed_domains", null)?.toSet() ?: DEFAULT_DOMAINS
        set(v) = prefs.edit().putStringSet("allowed_domains", v.toSet()).apply()

    /** After "Release the guard" ran its 24 hours: no Settings bounce, no device admin, no delays. */
    /** The trip's last day ("YYYY-MM-DD"), a guard rule. Empty: no end. */
    var tripEnd: String
        get() = prefs.getString("trip_end", "") ?: ""
        set(v) = prefs.edit().putString("trip_end", v).apply()

    /** The guard was ended after the trip: nothing is blocked or guarded any more. Logs stay. */
    var ended: Boolean
        get() = prefs.getBoolean("ended", false)
        set(v) {
            prefs.edit().putBoolean("ended", v).commit()
        }

    var endedAt: Long
        get() = prefs.getLong("ended_at", 0L)
        set(v) = prefs.edit().putLong("ended_at", v).apply()

    /** The trip end the "trip's over" notification was posted for. */
    var endNoticeFor: String
        get() = prefs.getString("end_notice_for", "") ?: ""
        set(v) = prefs.edit().putString("end_notice_for", v).apply()

    /** Epoch ms until which no rule can be loosened at all (see [RuleLock]). 0: no lock. */
    var lockUntil: Long
        get() = prefs.getLong("lock_until", 0L)
        set(v) {
            prefs.edit().putLong("lock_until", v).commit()
        }

    var released: Boolean
        get() = prefs.getBoolean("released", false)
        set(v) = prefs.edit().putBoolean("released", v).apply()

    /** Changes waiting out their 24 hours, as JSON (see [Changes]). */
    var pendingJson: String
        get() = prefs.getString("pending", "[]") ?: "[]"
        set(v) {
            prefs.edit().putString("pending", v).commit()
        }

    var rules: ChangeRules.Rules
        get() = ChangeRules.Rules(blocked, meditationPackages, allowedDomains, eveningStartMin, windowMinutes, sitThresholdMin, profile, windowLatestStartMin, tripEnd)
        set(r) {
            if (r.blocked != blocked) blocked = r.blocked
            if (r.meditation != meditationPackages) meditationPackages = r.meditation
            if (r.domains != allowedDomains) allowedDomains = r.domains
            if (r.eveningStartMin != eveningStartMin) eveningStartMin = r.eveningStartMin
            if (r.windowMinutes != windowMinutes) windowMinutes = r.windowMinutes
            if (r.sitThresholdMin != sitThresholdMin) sitThresholdMin = r.sitThresholdMin
            if (r.profile != profile) profile = r.profile
            if (r.latestStartMin != windowLatestStartMin) windowLatestStartMin = r.latestStartMin
            if (r.tripEnd != tripEnd) tripEnd = r.tripEnd
        }

    /** Every setting and state value, for export. */
    fun dump(): Map<String, *> = prefs.all

    // ---- Unlock state ----

    var windowDay: String?
        get() = prefs.getString("window_day", null)
        set(v) = prefs.edit().putString("window_day", v).apply()

    var windowStartedAt: Long
        get() = prefs.getLong("window_started_at", 0L)
        set(v) = prefs.edit().putLong("window_started_at", v).apply()

    /** package -> unlocked until (epoch ms), from emergency passes. */
    var passUnlocks: Map<String, Long>
        get() = try {
            val o = JSONObject(prefs.getString("pass_unlocks", "{}") ?: "{}")
            o.keys().asSequence().associateWith { o.getLong(it) }
        } catch (_: Exception) {
            emptyMap()
        }
        set(v) {
            val now = System.currentTimeMillis()
            val o = JSONObject()
            v.filter { it.value > now }.forEach { (k, t) -> o.put(k, t) }
            prefs.edit().putString("pass_unlocks", o.toString()).apply()
        }

    // ---- In-app sit timer ----

    var timerStartedAt: Long
        get() = prefs.getLong("timer_started_at", 0L)
        set(v) = prefs.edit().putLong("timer_started_at", v).apply()

    var timerDurationMs: Long
        get() = prefs.getLong("timer_duration_ms", 0L)
        set(v) = prefs.edit().putLong("timer_duration_ms", v).apply()

    data class Instead(val text: String, val pkg: String? = null)

    companion object {
        /** Reads both the old list of strings and the newer list of {text, pkg}. */
        fun parseInstead(s: String): List<Instead>? = try {
            val a = JSONArray(s)
            (0 until a.length()).mapNotNull { i ->
                val o = a.optJSONObject(i)
                val item = if (o != null) Instead(o.optString("text").trim(), o.optString("pkg").trim().ifEmpty { null }) else Instead(a.optString(i).trim())
                item.takeIf { it.text.isNotEmpty() }
            }
        } catch (_: Exception) {
            null
        }

        fun insteadJson(items: List<Instead>): JSONArray = JSONArray(
            items.filter { it.text.isNotBlank() }.map { i ->
                JSONObject().put("text", i.text.trim()).apply { i.pkg?.let { put("pkg", it) } }
            },
        )

        private const val KEY_MED = "meditation_packages"
        private const val KEY_BLOCKED = "blocked_packages"
        private const val KEY_KNOWN_BROWSERS = "known_browsers"
        val DEFAULT_DOMAINS = setOf("jpdb.io")
        val DEFAULT_INSTEAD = listOf(
            "Read on the e-reader",
            "An audiobook",
            "Write 1 journal page",
            "Walk to the konbini",
            "Today's quest",
            "A sento",
        )

        @Volatile private var defaults: Set<String>? = null
        @Volatile private var defaultsAt = 0L

        // Called on every notification: scanning installed apps each time would be wasteful.
        private fun cachedDefaults(ctx: Context): Set<String> {
            val now = System.currentTimeMillis()
            val d = defaults
            if (d != null && now - defaultsAt < 5 * 60_000) return d
            return Apps.meditationDefaults(ctx).also { defaults = it; defaultsAt = now }
        }
    }
}
