package io.github.dom1911k.japanquest.guard

import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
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
    private var imePkg: String? = null
    private var imeCheckedAt = 0L
    private var receiversOn = false

    private val recheckRunnable = Runnable { safely { currentPkg?.let { evaluate(it) } } }

    private val packageReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
            Thread { safely { addBrowsers() } }.start()
        }
    }

    // Unlocking the phone onto a blocked app produces no window event for that app.
    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) = recheck()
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
        safely {
            if (pkg == SYSTEM_UI || pkg == ime()) return@safely // shade, volume, keyboard: the app behind stays in front
            currentPkg = pkg
            evaluate(pkg)
        }
    }

    private fun evaluate(pkg: String) {
        handler.removeCallbacks(recheckRunnable)
        if (pkg == packageName) return
        if (pkg !in GuardPrefs(this).blocked) return
        val now = System.currentTimeMillis()
        val until = GuardState.unlockedUntil(this, pkg, now)
        if (until > now) {
            handler.postDelayed(recheckRunnable, until - now + 300)
            return
        }
        block(pkg)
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

    private fun collect(node: AccessibilityNodeInfo, out: MutableList<String>, depth: Int) {
        if (out.size >= MAX_TEXTS * 2 || depth > 25) return
        node.text?.toString()?.takeIf { it.isNotBlank() }?.let { out += it }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collect(child, out, depth + 1)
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
