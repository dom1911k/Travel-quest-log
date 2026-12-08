package io.github.dom1911k.japanquest.guard

import android.accessibilityservice.AccessibilityService
import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Watches which app comes to the front. A blocked app that isn't unlocked gets the block screen.
 * Fails open: if this service is off, dead or throws, nothing is blocked.
 */
class GuardAccessibilityService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var lastKey = ""
    private var currentPkg: String? = null
    private var currentActivity: String? = null
    private var tabSince = 0L
    private var imePkg: String? = null
    private var imeCheckedAt = 0L
    private var receiversOn = false
    private var lastBounceToast = 0L
    private var sitCheckedDay: String? = null
    private val myLabel by lazy { applicationInfo.loadLabel(packageManager).toString() }

    private val recheckRunnable = Runnable { safely { currentPkg?.let { evaluate(it) } } }

    private val packageReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
            Blocklist.forgetBrowsers()
            Thread { safely { addBrowsers() } }.start()
        }
    }

    // Unlocking the phone onto a blocked app produces no window event for that app.
    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            recheck()
            if (i.action == Intent.ACTION_USER_PRESENT) checkSit()
        }
    }

    /**
     * Records an auto-detected sit soon after it happens (the first unlock after meditating), so
     * the weekly review sees it even on days the app wasn't opened. Once per day until it's found.
     */
    private fun checkSit() {
        if (GuardPrefs(this).ended) return
        val day = DayClock.dayKey(System.currentTimeMillis(), java.time.ZoneId.systemDefault())
        if (sitCheckedDay == day) return
        Thread {
            safely { if (GuardState.sit(this).sat) sitCheckedDay = day }
        }.start()
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        running = true
        connectedAt = System.currentTimeMillis()
        DiagLog.service(this, "accessibility_connected")
        safely {
            ContextCompat.registerReceiver(
                this, packageReceiver,
                IntentFilter(Intent.ACTION_PACKAGE_ADDED).apply { addDataScheme("package") },
                ContextCompat.RECEIVER_EXPORTED,
            )
            ContextCompat.registerReceiver(
                this, screenReceiver,
                IntentFilter().apply {
                    addAction(Intent.ACTION_USER_PRESENT)
                    addAction(Intent.ACTION_SCREEN_ON)
                },
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiversOn = true
        }
        Thread { safely { addBrowsers() } }.start()
    }

    private fun addBrowsers() {
        val fresh = Blocklist.addNewBrowsers(this)
        if (fresh.isNotEmpty()) {
            DiagLog.service(this, "browsers_blocked: ${fresh.joinToString()}")
            recheck()
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        safely { logWindow(event, pkg) }
        if (pkg in Escape.SETTINGS || pkg in Escape.INSTALLERS) {
            val cls = event.className?.toString() ?: ""
            safely { guardSettings(pkg, cls, event) }
            // Settings fills its pages in after the window appears: look again shortly.
            handler.postDelayed({ safely { guardSettings(pkg, cls, null) } }, 400)
            handler.postDelayed({ safely { guardSettings(pkg, cls, null) } }, 1200)
        }
        safely {
            if (pkg == SYSTEM_UI || pkg == ime()) return@safely // shade, volume, keyboard: the app behind stays in front
            val cls = event.className?.toString() ?: ""
            if (pkg != currentPkg) currentActivity = null
            // Popups and menus also send window events; only an activity changes what's in front.
            if (cls.endsWith("Activity") && cls != currentActivity) {
                currentActivity = cls
                if (isCustomTab(cls)) tabSince = System.currentTimeMillis()
            }
            currentPkg = pkg
            evaluate(pkg)
        }
    }

    private fun evaluate(pkg: String) {
        handler.removeCallbacks(recheckRunnable)
        if (pkg == packageName) return
        // After the trip, once ended: nothing is blocked any more.
        if (GuardPrefs(this).ended) return
        Changes.applyDue(this)
        if (!Blocklist.isBlocked(this, pkg)) return
        val now = System.currentTimeMillis()
        val until = GuardState.unlockedUntil(this, pkg, now)
        if (until > now) {
            handler.postDelayed(recheckRunnable, until - now + 300)
            return
        }
        if (customTabMayStay(pkg, now)) return
        block(pkg)
    }

    private fun isCustomTab(cls: String?) = cls != null && cls.contains(".customtabs.")

    /**
     * A Chrome Custom Tab (jpdb's own icon opens one) may stay while its toolbar shows an allowed
     * site or Google's sign-in. Checked again every couple of seconds, since following a link
     * changes the page without a window event. Unknown (toolbar not drawn yet) gets 3 seconds.
     */
    private fun customTabMayStay(pkg: String, now: Long): Boolean {
        if (!isCustomTab(currentActivity)) return false
        val host = customTabHost(pkg)
        val ok = when {
            host != null -> WebHosts.allowed(host, GuardPrefs(this).allowedDomains)
            else -> now - tabSince < 3000
        }
        if (!ok) {
            DiagLog.service(this, "custom_tab_blocked: ${host ?: "unknown host"}")
            return false
        }
        // Keep looking while the screen is on (SCREEN_ON rechecks when it comes back).
        if (getSystemService(android.os.PowerManager::class.java).isInteractive) {
            handler.postDelayed(recheckRunnable, if (host == null) 400L else 1500L)
        }
        return true
    }

    private fun customTabHost(pkg: String): String? {
        val root = rootInActiveWindow ?: return null
        if (root.packageName?.toString() != pkg) return null
        return root.findAccessibilityNodeInfosByViewId("$pkg:id/url_bar")
            .firstNotNullOfOrNull { n -> n.text?.toString()?.let { WebHosts.hostOf(it) } }
    }

    private fun block(pkg: String) {
        if (BlockActivity.visibleFor == pkg) return
        startActivity(
            Intent(this, BlockActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(BlockActivity.EXTRA_PKG, pkg),
        )
        // If Android refused to show the block screen, at least leave the app.
        handler.postDelayed({
            safely {
                if (currentPkg == pkg && BlockActivity.visibleFor != pkg) {
                    DiagLog.service(this, "block_screen_missing: $pkg, went home")
                    performGlobalAction(GLOBAL_ACTION_HOME)
                }
            }
        }, 900)
    }

    // ---- Escape protection: the Settings pages that would switch the guard off ----

    private fun guardSettings(pkg: String, cls: String, event: AccessibilityEvent?) {
        val root = rootInActiveWindow ?: return
        if (root.packageName?.toString() != pkg) return
        if (GuardPrefs(this).released || GuardPrefs(this).ended) return
        val texts = ArrayList<String>()
        event?.text?.forEach { t -> t?.toString()?.takeIf { it.isNotBlank() }?.let { texts += it } }
        collect(root, texts, 0, limit = 200)
        val admin = getSystemService(DevicePolicyManager::class.java).isAdminActive(GuardPlugin.adminComponent(this))
        val page = Escape.guardedPage(pkg, cls, texts, myLabel, admin) ?: return
        performGlobalAction(GLOBAL_ACTION_HOME)
        val now = SystemClock.elapsedRealtime()
        if (now - lastBounceToast > 4000) {
            lastBounceToast = now
            Toast.makeText(
                this,
                "Japan Quest is guarding this page. To change it, release the guard in the app (takes 24 hours).",
                Toast.LENGTH_LONG,
            ).show()
            DiagLog.service(this, "bounced: ${page.name}")
        }
    }

    private fun ime(): String? {
        val now = System.currentTimeMillis()
        if (now - imeCheckedAt > 60_000) {
            imeCheckedAt = now
            imePkg = Settings.Secure.getString(contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)?.substringBefore('/')
        }
        return imePkg
    }

    // ---- Diagnostics: which windows come to the front, with texts for Settings pages (milestone 3). ----

    private fun logWindow(event: AccessibilityEvent, pkg: String) {
        val cls = event.className?.toString() ?: ""
        val key = "$pkg/$cls"
        val settingsLike = pkg in SETTINGS_PACKAGES
        if (key == lastKey && !settingsLike) return
        lastKey = key
        val o = JSONObject().put("pkg", pkg).put("cls", cls)
        if (settingsLike) o.put("texts", windowTexts(event))
        DiagLog.append(this, DiagLog.WINDOW, o)
    }

    private fun windowTexts(event: AccessibilityEvent): JSONArray {
        val out = ArrayList<String>()
        event.text?.forEach { t -> t?.toString()?.takeIf { it.isNotBlank() }?.let { out += it } }
        try {
            rootInActiveWindow?.let { collect(it, out, 0) }
        } catch (_: Exception) {
        }
        return JSONArray(out.distinct().take(MAX_TEXTS).map { it.take(80) })
    }

    private fun collect(node: AccessibilityNodeInfo, out: MutableList<String>, depth: Int, limit: Int = MAX_TEXTS * 2) {
        if (out.size >= limit || depth > 25) return
        node.text?.toString()?.takeIf { it.isNotBlank() }?.let { out += it }
        node.contentDescription?.toString()?.takeIf { it.isNotBlank() }?.let { out += it }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collect(child, out, depth + 1, limit)
        }
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        running = false
        if (instance === this) instance = null
        handler.removeCallbacksAndMessages(null)
        if (receiversOn) {
            safely { unregisterReceiver(packageReceiver) }
            safely { unregisterReceiver(screenReceiver) }
        }
        DiagLog.service(this, "accessibility_destroyed")
        super.onDestroy()
    }

    private inline fun safely(block: () -> Unit) {
        try {
            block()
        } catch (e: Throwable) {
            try {
                DiagLog.service(this, "accessibility_error: ${e.javaClass.simpleName}: ${e.message}")
            } catch (_: Throwable) {
            }
        }
    }

    companion object {
        @Volatile var running = false
        @Volatile var connectedAt = 0L
        @Volatile private var instance: GuardAccessibilityService? = null
        private const val MAX_TEXTS = 20
        private const val SYSTEM_UI = "com.android.systemui"
        val SETTINGS_PACKAGES = setOf(
            "com.android.settings",
            "com.google.android.permissioncontroller",
            "com.android.permissioncontroller",
            "com.google.android.packageinstaller",
            "com.android.packageinstaller",
        )

        /** Re-evaluate the app in front now (after an unlock, a blocklist change or the screen coming on). */
        fun recheck() {
            val s = instance ?: return
            s.handler.removeCallbacks(s.recheckRunnable)
            s.handler.post(s.recheckRunnable)
        }
    }
}
