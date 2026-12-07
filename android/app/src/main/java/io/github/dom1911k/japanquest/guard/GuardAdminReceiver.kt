package io.github.dom1911k.japanquest.guard

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

/** Device admin with no policies: while active, Android refuses a casual uninstall. */
class GuardAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        DiagLog.service(context, "device_admin_enabled")
    }

    override fun onDisabled(context: Context, intent: Intent) {
        DiagLog.service(context, "device_admin_disabled")
    }
}
