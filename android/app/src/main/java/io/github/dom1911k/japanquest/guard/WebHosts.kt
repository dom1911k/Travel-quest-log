package io.github.dom1911k.japanquest.guard

/**
 * Which pages a Chrome Custom Tab may show while the browsers are blocked: the allowed sites
 * (subdomains included) and Google's sign-in pages, so "Sign in with Google" works on jpdb.
 */
object WebHosts {
    /** "https://www.jpdb.io/review?x" or "jpdb.io" (Chrome's toolbar text) → "jpdb.io". */
    fun hostOf(display: String): String? {
        val s = display.trim().lowercase()
            .substringAfter("://")
            .substringBefore('/')
            .substringBefore('?')
            .substringBefore('#')
            .substringBefore(':')
            .removePrefix("www.")
        return s.takeIf { it.contains('.') && it.none { c -> c.isWhitespace() } }
    }

    fun isSignIn(host: String): Boolean =
        host == "accounts.youtube.com" || host.startsWith("accounts.google.")

    fun allowed(host: String, domains: Set<String>): Boolean =
        isSignIn(host) || domains.any { host == it || host.endsWith(".$it") }
}
