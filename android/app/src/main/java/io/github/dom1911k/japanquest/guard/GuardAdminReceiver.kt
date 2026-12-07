package io.github.dom1911k.japanquest.guard

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

/** Device admin with no policies: while active, Android refuses a casual uninstall. */
class GuardAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        DiagLog.service(context, "device_admin_enabled")
    }

    // Shown if someone gets to the deactivate button despite the Settings bounce.
    override fun onDisableRequested(context: Context, intent: Intent): CharSequence =
        "Japan Quest is guarding itself. Use \"Release the guard\" in the app instead; it takes 24 hours."

    override fun onDisabled(context: Context, intent: Intent) {
        DiagLog.service(context, "device_admin_disabled")
    }
}
