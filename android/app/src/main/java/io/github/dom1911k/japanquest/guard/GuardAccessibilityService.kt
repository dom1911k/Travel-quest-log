package io.github.dom1911k.japanquest.guard

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

/**
 * Milestone 0: only records which window comes to the front, so we can see on the real phone
 * what package/class names blocked apps and the guard's Settings pages report.
 * Blocking arrives in milestone 1. Fail open: if this service is off or dead, nothing is blocked.
 */
class GuardAccessibilityService : AccessibilityService() {

    private var lastKey = ""

    override fun onServiceConnected() {
        super.onServiceConnected()
        running = true
        connectedAt = System.currentTimeMillis()
        DiagLog.service(this, "accessibility_connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        val cls = event.className?.toString() ?: ""
        val key = "$pkg/$cls"
        // Settings pages are worth re-logging (same class, different page); other apps only on change.
        val settingsLike = pkg in SETTINGS_PACKAGES
        if (key == lastKey && !settingsLike) return
        lastKey = key
        val o = JSONObject().put("pkg", pkg).put("cls", cls)
        if (settingsLike) o.put("texts", windowTexts(event))
        DiagLog.append(this, DiagLog.WINDOW, o)
    }

    /** First few visible texts of a Settings window (titles, our app label), to tune matching later. */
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
        DiagLog.service(this, "accessibility_destroyed")
        super.onDestroy()
    }

    companion object {
        @Volatile var running = false
        @Volatile var connectedAt = 0L
        private const val MAX_TEXTS = 20
        val SETTINGS_PACKAGES = setOf(
            "com.android.settings",
            "com.google.android.permissioncontroller",
            "com.android.permissioncontroller",
            "com.google.android.packageinstaller",
            "com.android.packageinstaller",
        )
    }
}
