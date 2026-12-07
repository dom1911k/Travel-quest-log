package io.github.dom1911k.japanquest.guard

import android.Manifest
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
import com.getcapacitor.PermissionState
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray

/**
 * The web UI's door to the native guard. All guard state lives natively; the web layer only
 * reads and writes it through these methods.
 */
@CapacitorPlugin(
    name = "Guard",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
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

    // ---- Guard state ----

    @PluginMethod
    fun getState(call: PluginCall) = background(call) { stateJson() }

    @PluginMethod
    fun startWindow(call: PluginCall) = background(call) {
        GuardState.startWindow(ctx)
        stateJson()
    }

    @PluginMethod
    fun confirmSit(call: PluginCall) = background(call) {
        val ok = GuardState.confirmManualSit(ctx, call.getString("where") ?: "")
        stateJson().put("ok", ok)
    }

    private fun stateJson(): JSObject {
        val s = GuardState.snapshot(ctx)
        val p = GuardPrefs(ctx)
        return JSObject()
            .put("now", s.now)
            .put("day", s.day)
            .put(
                "sit",
                JSObject()
                    .put("sat", s.sit.sat)
                    .put("method", s.sit.method)
                    .put("detail", s.sit.detail)
                    .put("autoMs", s.sit.autoMs)
                    .put("thresholdMs", s.sit.thresholdMs),
            )
            .put(
                "window",
                JSObject()
                    .put("state", s.window.state.name)
                    .put("endsAt", s.window.endsAt)
                    .put("opensAt", s.window.opensAt)
                    .put("minutes", p.windowMinutes),
            )
            .put("passesToday", s.passesToday)
            .put("nextWaitMs", s.nextWaitMs)
            .put("timer", timerJson())
            .put("guardOn", accessibilityEnabled(ctx))
    }

    // ---- Sit timer ----

    @PluginMethod
    fun startTimer(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "timerPermissionResult")
            return
        }
        startTimerNow(call)
    }

    // The timer runs either way; without the permission its notification just stays hidden.
    @PermissionCallback
    private fun timerPermissionResult(call: PluginCall) = startTimerNow(call)

    private fun startTimerNow(call: PluginCall) {
        try {
            TimerService.start(ctx, call.getInt("minutes", 15) ?: 15)
            call.resolve(timerJson())
        } catch (e: Exception) {
            call.reject("Could not start the timer: ${e.message}")
        }
    }

    @PluginMethod
    fun stopTimer(call: PluginCall) {
        TimerService.stop(ctx)
        call.resolve()
    }

    private fun timerJson(): JSObject {
        val p = GuardPrefs(ctx)
        val running = p.timerStartedAt != 0L
        return JSObject()
            .put("running", running)
            .put("endsAt", if (running) p.timerStartedAt + p.timerDurationMs else 0L)
            .put("minutes", p.timerDurationMs / 60_000)
    }

    // ---- Blocklist and settings ----

    @PluginMethod
    fun getBlocklist(call: PluginCall) = background(call) {
        JSObject().put("packages", JSArray(GuardPrefs(ctx).blocked.sorted()))
    }

    @PluginMethod
    fun setBlocklist(call: PluginCall) {
        val list = call.getArray("packages")?.toList<String>() ?: return call.reject("packages missing")
        GuardPrefs(ctx).blocked = list.toSet()
        GuardAccessibilityService.recheck()
        call.resolve()
    }

    @PluginMethod
    fun getGuardSettings(call: PluginCall) {
        val p = GuardPrefs(ctx)
        call.resolve(
            JSObject()
                .put("eveningStartMin", p.eveningStartMin)
                .put("windowMinutes", p.windowMinutes)
                .put("sitThresholdMin", p.sitThresholdMin)
                .put("instead", JSArray(p.instead)),
        )
    }

    @PluginMethod
    fun setGuardSettings(call: PluginCall) {
        val p = GuardPrefs(ctx)
        call.getInt("eveningStartMin")?.let { p.eveningStartMin = it }
        call.getInt("sitThresholdMin")?.let { p.sitThresholdMin = it }
        call.getArray("instead")?.toList<String>()?.let { p.instead = it }
        GuardAccessibilityService.recheck()
        getGuardSettings(call)
    }

    // ---- Guard log ----

    @PluginMethod
    fun getLog(call: PluginCall) = background(call) {
        JSObject().put("entries", JSONArray(GuardLog.all(ctx).reversed()))
    }

    // ---- Navigation from the block screen and notifications ----

    /** The page the app was opened for (block screen, timer notification), once. */
    @PluginMethod
    fun takeLaunchPage(call: PluginCall) {
        val i = activity?.intent
        val page = i?.getStringExtra(BlockActivity.EXTRA_PAGE)
        i?.removeExtra(BlockActivity.EXTRA_PAGE)
        call.resolve(JSObject().put("page", page))
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        val page = intent.getStringExtra(BlockActivity.EXTRA_PAGE) ?: return
        intent.removeExtra(BlockActivity.EXTRA_PAGE)
        notifyListeners("navigate", JSObject().put("page", page))
    }

    private fun background(call: PluginCall, work: () -> JSObject) {
        Thread {
            try {
                call.resolve(work())
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }.start()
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
