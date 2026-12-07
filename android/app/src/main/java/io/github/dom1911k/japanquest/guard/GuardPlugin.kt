package io.github.dom1911k.japanquest.guard

import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The web UI's door to the native guard. All guard state lives natively; the web layer only
 * reads and writes it through these methods.
 */
@CapacitorPlugin(name = "Guard")
class GuardPlugin : Plugin() {

    private val ctx: Context get() = context

    // ---- Permissions & onboarding ----

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val r = JSObject()
        r.put("usageAccess", hasUsageAccess(ctx))
        r.put("notificationAccess", NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName))
        r.put("notificationListenerConnected", GuardNotificationListener.connected)
        r.put("accessibility", accessibilityEnabled(ctx))
        r.put("accessibilityRunning", GuardAccessibilityService.running)
        r.put("deviceAdmin", ctx.getSystemService(DevicePolicyManager::class.java).isAdminActive(adminComponent(ctx)))
        r.put("overlay", Settings.canDrawOverlays(ctx))
        r.put("sdk", Build.VERSION.SDK_INT)
        r.put("device", "${Build.MANUFACTURER} ${Build.MODEL}")
        r.put("version", try {
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName
        } catch (_: Exception) {
            "?"
        })
        call.resolve(r)
    }

    @PluginMethod
    fun openSetting(call: PluginCall) {
        val kind = call.getString("kind") ?: return call.reject("kind missing")
        val pkgUri = Uri.parse("package:${ctx.packageName}")
        val attempts: List<Intent> = when (kind) {
            "usage" -> listOf(
                Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, pkgUri),
                Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS),
            )
            "notifications" -> listOfNotNull(
                if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(
                        Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                        ComponentName(ctx, GuardNotificationListener::class.java).flattenToString(),
                    ) else null,
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS),
            )
            "accessibility" -> listOf(
                Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                    .putExtra(Intent.EXTRA_COMPONENT_NAME, ComponentName(ctx, GuardAccessibilityService::class.java).flattenToString()),
                Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),
            )
            "admin" -> listOf(
                Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                    .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent(ctx))
                    .putExtra(
                        DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                        "Stops an impulsive uninstall. You can release it in the app with a 24-hour wait.",
                    ),
            )
            "overlay" -> listOf(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkgUri))
            "appInfo" -> listOf(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri))
            else -> return call.reject("unknown kind $kind")
        }
        for (i in attempts) {
            try {
                // The device-admin dialog must stay in our task so it returns here.
                if (kind != "admin") i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (kind == "admin") activity.startActivity(i) else ctx.startActivity(i)
                return call.resolve()
            } catch (_: Exception) {
                // Try the next, more general screen.
            }
        }
        call.reject("No settings screen found for $kind")
    }

    // ---- Apps ----

    @PluginMethod
    fun listApps(call: PluginCall) {
        val withIcons = call.getBoolean("icons", true) == true
        Thread {
            try {
                val arr = JSArray()
                val browsers = Apps.browsers(ctx)
                for (a in Apps.launchable(ctx)) {
                    val o = JSObject().put("pkg", a.pkg).put("label", a.label).put("browser", a.pkg in browsers)
                    if (withIcons) Apps.iconBase64(ctx, a.pkg)?.let { o.put("icon", it) }
                    arr.put(o)
                }
                call.resolve(JSObject().put("apps", arr))
            } catch (e: Exception) {
                call.reject("Could not list apps: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun getMeditationPackages(call: PluginCall) {
        val p = GuardPrefs(ctx)
        call.resolve(
            JSObject()
                .put("packages", JSArray(p.meditationPackages.toList()))
                .put("isDefault", p.meditationIsDefault),
        )
    }

    @PluginMethod
    fun setMeditationPackages(call: PluginCall) {
        val list = call.getArray("packages")?.toList<String>() ?: return call.reject("packages missing")
        GuardPrefs(ctx).meditationPackages = list.toSet()
        call.resolve()
    }

    // ---- Diagnostics (milestone 0) ----

    @PluginMethod
    fun getDiagnostics(call: PluginCall) {
        val from = call.getLong("from")
        Thread {
            try {
                call.resolve(Diagnostics.build(ctx, from))
            } catch (e: Exception) {
                call.reject("Diagnostics failed: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun clearDiagnostics(call: PluginCall) {
        DiagLog.clear(ctx)
        call.resolve()
    }

    companion object {
        fun adminComponent(ctx: Context) = ComponentName(ctx, GuardAdminReceiver::class.java)

        fun hasUsageAccess(ctx: Context): Boolean {
            val ops = ctx.getSystemService(AppOpsManager::class.java)
            val mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
            return mode == AppOpsManager.MODE_ALLOWED
        }

        fun accessibilityEnabled(ctx: Context): Boolean {
            val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
            val me = ComponentName(ctx, GuardAccessibilityService::class.java)
            return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
        }
    }
}
