package io.github.dom1911k.japanquest.guard

/**
 * Which Settings pages would switch the guard off. Matched tightly on the page's texts plus our
 * own app label, so the rest of Settings always works.
 */
object Escape {
    enum class Page { APP_INFO, ACCESSIBILITY, DEVICE_ADMIN, UNINSTALL }

    val SETTINGS = setOf("com.android.settings", "com.google.android.settings")
    val INSTALLERS = setOf("com.google.android.packageinstaller", "com.android.packageinstaller")

    fun guardedPage(pkg: String, cls: String, texts: List<String>, label: String, adminActive: Boolean): Page? {
        if (texts.none { it.trim() == label }) return null
        val has = { s: String -> texts.any { it.trim().equals(s, ignoreCase = true) } }
        val lower = texts.map { it.lowercase() }
        if (pkg in INSTALLERS) {
            // Uninstalling, never updating (the in-app updater goes through the same installer).
            return if (lower.any { "uninstall" in it }) Page.UNINSTALL else null
        }
        if (pkg !in SETTINGS) return null
        if (cls.contains("DeviceAdminAdd") || lower.any { "deactivate this device admin" in it }) {
            // While inactive this page is where you switch the device admin on: let it be.
            return if (adminActive) Page.DEVICE_ADMIN else null
        }
        if (has("Use $label") || has("$label shortcut")) return Page.ACCESSIBILITY
        if (has("App info") && (has("Force stop") || has("Uninstall") || has("Disable"))) return Page.APP_INFO
        return null
    }
}
