package io.github.dom1911k.japanquest.guard

import android.content.Context

/** Default blocklist, resolved from what is installed. */
object Blocklist {
    /** App labels (lower case) preselected if installed. */
    private val LABELS = setOf(
        "chrome", "youtube", "netflix",
        "ebay", "kleinanzeigen", "ebay kleinanzeigen", "willhaben", "vinted",
        "taobao", "淘宝", "xianyu", "闲鱼", "goofish",
        "reddit",
    )

    /** Fallback for the same apps when a store ships them under a different label. Only used if installed. */
    private val PACKAGES = setOf(
        "com.android.chrome", "com.google.android.youtube", "com.netflix.mediaclient",
        "com.ebay.mobile", "com.ebay.kleinanzeigen", "at.willhaben", "fr.vinted",
        "com.taobao.taobao", "com.taobao.idlefish", "com.reddit.frontpage",
    )

    fun defaults(ctx: Context): Set<String> {
        val named = Apps.launchable(ctx)
            .filter { it.label.trim().lowercase() in LABELS || it.pkg in PACKAGES }
            .map { it.pkg }
        return (named + Apps.browsers(ctx)).toSet()
    }

    @Volatile private var browserCache: Set<String>? = null
    @Volatile private var browserCacheAt = 0L

    /** Installed browsers, cached for a few minutes (checked on every window change in strict mode). */
    fun browsersCached(ctx: Context): Set<String> {
        val now = System.currentTimeMillis()
        browserCache?.let { if (now - browserCacheAt < 5 * 60_000) return it }
        return Apps.browsers(ctx).also { browserCache = it; browserCacheAt = now }
    }

    fun forgetBrowsers() {
        browserCache = null
    }

    /** Blocked: on the list, or (strict device) any browser at all. */
    fun isBlocked(ctx: Context, pkg: String, prefs: GuardPrefs = GuardPrefs(ctx)): Boolean =
        pkg in prefs.blocked || (prefs.strict && pkg in browsersCached(ctx))

    /**
     * Any newly installed browser is blocked right away, so a second browser can't become a
     * loophole. A browser you removed from the list stays removed (it is "known").
     */
    fun addNewBrowsers(ctx: Context): Set<String> {
        val prefs = GuardPrefs(ctx)
        val blocked = prefs.blocked
        val known = prefs.knownBrowsers
        val fresh = Apps.browsers(ctx) - known
        if (fresh.isNotEmpty()) {
            prefs.blocked = blocked + fresh
            prefs.knownBrowsers = known + fresh
        }
        return fresh
    }
}
