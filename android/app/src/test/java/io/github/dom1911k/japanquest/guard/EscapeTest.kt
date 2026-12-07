package io.github.dom1911k.japanquest.guard

import io.github.dom1911k.japanquest.guard.Escape.Page
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class EscapeTest {
    private val label = "Japan Quest"
    private val settings = "com.android.settings"
    private fun page(texts: List<String>, cls: String = "com.android.settings.SubSettings", pkg: String = settings, admin: Boolean = true) =
        Escape.guardedPage(pkg, cls, texts, label, admin)

    @Test
    fun guardsOurAccessibilityPage() {
        // Texts as captured on the Pixel.
        assertEquals(
            Page.ACCESSIBILITY,
            page(listOf("Japan Quest", "Use Japan Quest", "Options", "Japan Quest shortcut", "Off", "App info", "Japan Quest watches which app is in front")),
        )
    }

    @Test
    fun guardsOurAppInfoPage() {
        assertEquals(Page.APP_INFO, page(listOf("App info", "Japan Quest", "Open", "Uninstall", "Force stop", "Notifications")))
    }

    @Test
    fun guardsTheDeviceAdminPageOnlyWhileActive() {
        val texts = listOf("Activate device admin app?", "Japan Quest", "Keeps Japan Quest from being uninstalled on impulse.")
        val cls = "com.android.settings.applications.specialaccess.deviceadmin.DeviceAdminAdd"
        assertEquals(Page.DEVICE_ADMIN, page(texts, cls, admin = true))
        assertNull(page(texts, cls, admin = false))
    }

    @Test
    fun guardsUninstallButNotUpdate() {
        val installer = "com.google.android.packageinstaller"
        assertEquals(Page.UNINSTALL, page(listOf("Japan Quest", "Do you want to uninstall this app?", "Cancel", "OK"), pkg = installer))
        assertNull(page(listOf("Japan Quest", "Do you want to update this app?", "Cancel", "Update"), pkg = installer))
    }

    @Test
    fun leavesTheRestOfSettingsAlone() {
        assertNull(page(listOf("Accessibility", "Downloaded apps", "Japan Quest", "On"), "com.android.settings.Settings\$AccessibilitySettingsActivity"))
        assertNull(page(listOf("App info", "Chrome", "Open", "Uninstall", "Force stop")))
        assertNull(page(listOf("All apps", "Japan Quest", "Insight Timer")))
        assertNull(page(listOf("Use Japan Quest"), pkg = "com.android.chrome"))
    }
}
