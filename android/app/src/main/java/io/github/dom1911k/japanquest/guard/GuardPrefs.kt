package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.SharedPreferences

/**
 * Native guard state. Lives in SharedPreferences (not the WebView's IndexedDB) because the
 * accessibility service and the notification listener must work while the WebView is not running.
 */
class GuardPrefs(ctx: Context) {
    private val app = ctx.applicationContext
    private val prefs: SharedPreferences = app.getSharedPreferences("guard", Context.MODE_PRIVATE)

    /** Packages whose activity counts as a sit. Defaults: Insight Timer / AudioDharma if installed. */
    var meditationPackages: Set<String>
        get() = prefs.getStringSet(KEY_MED, null)?.toSet() ?: cachedDefaults(app)
        set(v) = prefs.edit().putStringSet(KEY_MED, v.toSet()).apply()

    val meditationIsDefault: Boolean get() = !prefs.contains(KEY_MED)

    companion object {
        private const val KEY_MED = "meditation_packages"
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
