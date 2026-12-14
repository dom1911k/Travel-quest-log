package io.github.dom1911k.japanquest.guard

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Watches which app comes to the front. A blocked app that isn't unlocked gets the block screen,
 * every time it comes to the front. Three ways in, because Android doesn't always send the first:
 * the window event of an app opening, the windows on screen changing, and a 1-second watchdog that
 * looks at the windows on screen while the screen is on.
 * Fails open: if this service is off, dead or throws, nothing is blocked.
 */
class GuardAccessibilityService : AccessibilityService() {

    private val handler = Handler(Looper.getMainLooper())
    private var lastKey = ""
    private var currentPkg: String? = null
    private var lastFront: String? = null
    /** The last activity seen per app (window events, usage events), and when. */
    private val activityOf = HashMap<String, Pair<String, Long>>()
    private var tabSince = 0L
    private var imePkg: String? = null
    private var imeCheckedAt = 0L
    private var receiversOn = false
    private var lastBounceToast = 0L
    private var sitCheckedDay: String? = null
    private val myLabel by lazy { applicationInfo.loadLabel(packageManager).toString() }

    private val recheckRunnable = Runnable { safely { evaluate("recheck") } }

    // Windows change in bursts (a window opening, focus moving, a picture-in-picture drag): look once.
    private var windowsPending = false
    private val windowsRunnable = Runnable {
        windowsPending = false
        safely { evaluate("windows") }
    }

    // The watchdog: once a second while the screen is on.
    private var watching = false
    private val watchdog = object : Runnable {
        override fun run() {
            if (!watching) return
            safely { watch() }
            handler.postDelayed(this, WATCH_MS)
        }
    }

    // The block screen being launched (so a second trigger doesn't launch it again meanwhile).
    private var launching: String? = null
    private var launchingAt = 0L
    private var frontSource = ""
    private var sourceLoggedAt = 0L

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
            if (i.action == Intent.ACTION_SCREEN_OFF) {
                stopWatchdog()
                return
            }
            startWatchdog()
            safely { evaluate("screen") }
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
                    addAction(Intent.ACTION_SCREEN_OFF)
                },
                ContextCompat.RECEIVER_EXPORTED,
            )
            receiversOn = true
        }
        Thread { safely { addBrowsers() } }.start()
        startWatchdog()
    }

    private fun addBrowsers() {
        val fresh = Blocklist.addNewBrowsers(this)
        if (fresh.isNotEmpty()) {
            DiagLog.service(this, "browsers_blocked: ${fresh.joinToString()}")
            recheck()
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
            if (!windowsPending) {
                windowsPending = true
                handler.postDelayed(windowsRunnable, 150)
            }
            return
        }
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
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
            // Popups and menus also send window events; only an activity changes what's in front.
            if (cls.endsWith("Activity")) {
                val now = System.currentTimeMillis()
                val was = activityOf.put(pkg, cls to now)?.first
                if (isCustomTab(cls) && was != cls) tabSince = now
            }
            currentPkg = pkg
            evaluate("event", eventPkg = pkg)
        }
    }

    /**
     * Looks at what is on screen and blocks, allows or does nothing.
     * @param trigger what made us look: event, windows, watchdog, screen or recheck (for the log)
     * @param eventPkg the app a window event just reported in front
     * @param seen what the watchdog already read from the screen
     * @param missed the watchdog found an app in front that no window event reported
     */
    private fun evaluate(trigger: String, eventPkg: String? = null, seen: FrontRules.Front? = null, missed: Boolean = false) {
        handler.removeCallbacks(recheckRunnable)
        if (eventPkg == packageName) return
        val prefs = GuardPrefs(this)
        // After the trip, once ended: nothing is blocked any more.
        if (prefs.ended) return
        // Behind the lock screen nothing is in front; unlocking looks again (USER_PRESENT, watchdog).
        if (keyguardLocked()) return
        Changes.applyDue(this)
        val now = System.currentTimeMillis()
        val real = seen ?: frontNow()
        val front = eventPkg ?: real?.pkg ?: if (real == null) currentPkg else null
        val shown = real?.shown ?: listOfNotNull(front?.let { FrontRules.Shown(it) })
        // Something else came to the front: a Custom Tab whose toolbar isn't readable yet gets its 3 seconds.
        if (front != lastFront) {
            lastFront = front
            tabSince = now
        }
        val v = FrontRules.decide(
            FrontRules.Facts(front, shown, real?.split == true, packageName, ime(), BlockActivity.visibleFor, now),
            blocked = { Blocklist.isBlocked(this, it, prefs) },
            unlockedUntil = { GuardState.unlockedUntil(this, it, now) },
            tabMayStay = { customTabMayStay(it, now) },
        )
        when (v.act) {
            FrontRules.Act.ALLOW -> if (v.until > now) handler.postDelayed(recheckRunnable, v.until - now + 300)
            FrontRules.Act.BLOCK -> block(v, trigger, missed = missed && v.pkg == front)
            FrontRules.Act.NOTHING -> {}
        }
    }

    // ---- The watchdog: resuming a running app may send no window event at all ----

    private fun startWatchdog() {
        if (watching) return
        if (getSystemService(PowerManager::class.java)?.isInteractive == false) return
        watching = true
        handler.postDelayed(watchdog, WATCH_MS)
    }

    private fun stopWatchdog() {
        watching = false
        handler.removeCallbacks(watchdog)
    }

    private fun watch() {
        // The block screen is up: nothing to do until it goes.
        if (BlockActivity.visibleFor != null) return
        if (GuardPrefs(this).ended || keyguardLocked()) return
        val seen = frontNow() ?: return
        // Our own app in front (and nothing beside it): nothing to do.
        if (seen.shown.all { it.pkg == packageName }) return
        val pkg = seen.pkg
        val missed = pkg != null && pkg != currentPkg && pkg != SYSTEM_UI && pkg != ime()
        if (missed) currentPkg = pkg // the events missed a change of app
        evaluate("watchdog", seen = seen, missed = missed)
    }

    /**
     * What is on screen now: the windows (needs flagRetrieveInteractiveWindows), or, if Android
     * gives none, the latest activity resumed in the last 10 seconds. Null if neither knows.
     */
    private fun frontNow(): FrontRules.Front? {
        val wins = try {
            windows
        } catch (e: Exception) {
            null
        }
        if (!wins.isNullOrEmpty()) {
            val list = wins.map { w ->
                val app = w.type == AccessibilityWindowInfo.TYPE_APPLICATION
                FrontRules.Win(
                    app = app,
                    pkg = if (app) rootOf(w)?.packageName?.toString() else null,
                    focused = w.isFocused,
                    active = w.isActive,
                    pip = w.isInPictureInPictureMode,
                    layer = w.layer,
                    divider = w.type == AccessibilityWindowInfo.TYPE_SPLIT_SCREEN_DIVIDER,
                )
            }
            val f = FrontRules.fromWindows(list)
            if (f != null) return f.also { source("windows") }
            // Windows, but none is an app (the shade pulled all the way down): nothing in front.
            if (list.none { it.app }) return FrontRules.Front(null, emptyList()).also { source("windows") }
        }
        return FrontRules.fromUsage(usageEvents(10_000)).also { source(if (it == null) "none" else "usage") }
    }

    // Only the root node: its package is all we need, so don't make the app send its views too.
    private fun rootOf(w: AccessibilityWindowInfo): AccessibilityNodeInfo? =
        if (Build.VERSION.SDK_INT >= 33) w.getRoot(0) else w.root

    /** Logs when the way we learn the front app changes (windows → usage events, say), once a minute at most. */
    private fun source(s: String) {
        if (s == frontSource) return
        val t = SystemClock.elapsedRealtime()
        if (frontSource.isNotEmpty() && t - sourceLoggedAt < 60_000) return
        frontSource = s
        sourceLoggedAt = t
        DiagLog.service(this, "front_source: $s")
    }

    private fun usageEvents(ms: Long): List<FrontRules.Ev> {
        val usm = getSystemService(UsageStatsManager::class.java) ?: return emptyList()
        val now = System.currentTimeMillis()
        val events = try {
            usm.queryEvents(now - ms, now)
        } catch (_: Exception) {
            null
        } ?: return emptyList()
        val out = ArrayList<FrontRules.Ev>()
        val e = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val t = e.eventType
            val p = e.packageName ?: continue
            if (t == FrontRules.RESUMED || t == FrontRules.PAUSED || t == FrontRules.STOPPED) {
                out += FrontRules.Ev(e.timeStamp, p, e.className, t)
            }
        }
        return out
    }

    private fun keyguardLocked() = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true

    private fun isCustomTab(cls: String?) = cls != null && cls.contains(".customtabs.")

    /**
     * A Chrome Custom Tab (jpdb's own icon opens one) may stay while its toolbar shows an allowed
     * site or Google's sign-in. Checked again every couple of seconds, since following a link
     * changes the page without a window event. Unknown (toolbar not drawn yet) gets 3 seconds.
     */
    private fun customTabMayStay(pkg: String, now: Long): Boolean {
        // Which of the app's activities is showing. jpdb's tab often comes back (its icon, Recents,
        // "Open jpdb") with no window event, so ask the usage events rather than trust the last event.
        val known = activityOf[pkg]
        val cls = FrontRules.activityNow(usageEvents(10_000), pkg, known?.first, known?.second ?: 0L)
        if (cls != null && cls != known?.first) {
            activityOf[pkg] = cls to now
            if (isCustomTab(cls)) tabSince = now
        }
        if (!isCustomTab(cls)) return false
        val host = customTabHost(pkg)
        val ok = FrontRules.tabMayStay(true, host, GuardPrefs(this).allowedDomains, now - tabSince)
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

    /** The site in the app's toolbar, from any of its windows (a menu or a dialog may be on top). */
    private fun customTabHost(pkg: String): String? {
        val roots = try {
            windows.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION && !it.isInPictureInPictureMode }
                .mapNotNull { rootOf(it) }
        } catch (_: Exception) {
            emptyList()
        } + listOfNotNull(rootInActiveWindow)
        return roots.filter { it.packageName?.toString() == pkg }.firstNotNullOfOrNull { root ->
            root.findAccessibilityNodeInfosByViewId("$pkg:id/url_bar")
                .firstNotNullOfOrNull { n -> n.text?.toString()?.let { WebHosts.hostOf(it) } }
        }
    }

    /**
     * Shows the block screen for v.pkg: a fresh one each time (it closes itself when it leaves the
     * screen). In split screen, first Home, so it doesn't open into one half. A video in
     * picture-in-picture floats over everything, so its window is closed.
     */
    private fun block(v: FrontRules.Verdict, trigger: String, retry: Boolean = false, missed: Boolean = false) {
        val pkg = v.pkg ?: return
        if (BlockActivity.visibleFor == pkg) return
        val t = SystemClock.elapsedRealtime()
        if (launching == pkg && t - launchingAt < CHECK_MS) return // already on its way
        launching = pkg
        launchingAt = t
        if (missed) DiagLog.service(this, "watchdog_caught: $pkg")
        val how = when (v.where) {
            FrontRules.Where.FRONT -> ""
            FrontRules.Where.SPLIT -> ", split screen"
            FrontRules.Where.PIP -> ", picture-in-picture"
        }
        DiagLog.service(this, "block: $pkg ($trigger$how${if (retry) ", retry" else ""})")
        when (v.where) {
            FrontRules.Where.FRONT -> launchBlock(pkg)
            FrontRules.Where.SPLIT -> {
                performGlobalAction(GLOBAL_ACTION_HOME)
                handler.postDelayed({ safely { launchBlock(pkg) } }, 300)
            }
            FrontRules.Where.PIP -> {
                closePip(pkg)
                launchBlock(pkg)
            }
        }
        handler.postDelayed({ safely { checkShown(v, trigger, retry, t) } }, CHECK_MS)
    }

    private fun launchBlock(pkg: String) {
        startActivity(
            Intent(this, BlockActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(BlockActivity.EXTRA_PKG, pkg),
        )
    }

    /**
     * 900 ms after a block: did the block screen come? If not and the app is really still on screen
     * (read from the windows, not from the events), Android refused it: go Home and try once more.
     */
    private fun checkShown(v: FrontRules.Verdict, trigger: String, retry: Boolean, startedAt: Long) {
        val pkg = v.pkg ?: return
        if (launching == pkg && launchingAt == startedAt) launching = null
        // Up now, or up since this attempt (and already left again).
        if (BlockActivity.visibleFor == pkg || BlockActivity.visibleAt >= startedAt) {
            DiagLog.service(this, "block_visible: $pkg after ${BlockActivity.visibleAt - startedAt} ms")
            return
        }
        val real = frontNow()
        // (After split screen we went Home ourselves: the block screen must be there regardless.)
        if (v.where != FrontRules.Where.SPLIT && real != null && real.pkg != pkg && real.shown.none { it.pkg == pkg }) {
            DiagLog.service(this, "block_not_shown: $pkg, no longer on screen")
            return
        }
        val known = if (real == null) " (front app unknown)" else ""
        DiagLog.service(this, "block_screen_missing: $pkg ($trigger)$known, went home${if (retry) "" else ", trying again"}")
        performGlobalAction(GLOBAL_ACTION_HOME)
        if (!retry) {
            val again = if (v.where == FrontRules.Where.PIP) v else v.copy(where = FrontRules.Where.FRONT)
            handler.postDelayed({ safely { block(again, trigger, retry = true) } }, 500)
        }
    }

    /** Closes a picture-in-picture window (its Dismiss action, the same as dragging it to the X). */
    private fun closePip(pkg: String) {
        val root = windows.filter { it.isInPictureInPictureMode }.firstNotNullOfOrNull { w ->
            w.root?.takeIf { it.packageName?.toString() == pkg }
        }
        val ok = root?.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_DISMISS.id) == true
        DiagLog.service(this, if (ok) "pip_closed: $pkg" else "pip_close_failed: $pkg")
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
        stopWatchdog()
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
        private const val WATCH_MS = 1000L
        private const val CHECK_MS = 900L
        private const val SYSTEM_UI = FrontRules.SYSTEM_UI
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
