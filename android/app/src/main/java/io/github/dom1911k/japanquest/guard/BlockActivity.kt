package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import io.github.dom1911k.japanquest.MainActivity
import java.util.Date
import kotlin.math.max

/**
 * The block screen. Calm, not scolding: today's sit, the evening window, things to do instead,
 * and the emergency pass. Built in code so it works without the WebView.
 */
class BlockActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var content: LinearLayout
    private var pkg = ""
    private var label = ""
    private var snap: Snapshot? = null

    private var emergencyOpen = false
    private var reasonDraft = ""
    private var notice: String? = null
    private var wait: Wait? = null
    private var countdown: TextView? = null
    private var progress: ProgressBar? = null

    private class Wait(val reason: String, val waitMs: Long, val startedAt: Long)

    private val tick = object : Runnable {
        override fun run() {
            val w = wait ?: return
            val left = w.waitMs - (SystemClock.elapsedRealtime() - w.startedAt)
            if (left <= 0) {
                finishWait(w)
                return
            }
            countdown?.text = clock(left)
            progress?.progress = ((w.waitMs - left) * 1000 / w.waitMs).toInt()
            handler.postDelayed(this, 250)
        }
    }

    private val refresher = object : Runnable {
        override fun run() {
            if (!emergencyOpen && wait == null) load()
            handler.postDelayed(this, 30_000)
        }
    }

    /** Day or evening colours, picked again at every render. */
    private var pal = Palette.DAY

    private fun applyPalette() {
        pal = Palette.now(this)
        window.decorView.setBackgroundColor(pal.washi)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !pal.dark
            isAppearanceLightNavigationBars = !pal.dark
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyPalette()
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(24), dp(24), dp(32))
        }
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            addView(content)
        }
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(scroll)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = goHome()
        })
        takeIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (wait == null) takeIntent(intent)
    }

    private fun takeIntent(i: Intent) {
        val p = i.getStringExtra(EXTRA_PKG) ?: ""
        if (p != pkg) {
            emergencyOpen = false
            reasonDraft = ""
            notice = null
        }
        // This screen closes when it leaves, so say here why the last pass didn't come.
        val left = passLeft
        if (left != null && left.first == p && SystemClock.elapsedRealtime() - left.second < 10 * 60_000L) {
            notice = "You left the screen, so the pass was cancelled."
        }
        passLeft = null
        pkg = p
        label = if (p.isEmpty()) "This app" else Apps.label(this, p)
        render()
    }

    override fun onResume() {
        super.onResume()
        visibleFor = pkg
        visibleAt = SystemClock.elapsedRealtime()
        handler.removeCallbacks(refresher)
        handler.post(refresher)
    }

    override fun onPause() {
        super.onPause()
        if (visibleFor == pkg) visibleFor = null
        handler.removeCallbacks(refresher)
    }

    override fun onStop() {
        super.onStop()
        // Leaving the block screen cancels a pass that is still waiting.
        val w = wait
        if (w != null) {
            wait = null
            handler.removeCallbacks(tick)
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            GuardState.logCancelledPass(this, pkg, w.reason, w.waitMs, SystemClock.elapsedRealtime() - w.startedAt)
            passLeft = pkg to SystemClock.elapsedRealtime()
        }
        // Gone for good: the next block is a fresh launch. Android 14+ may refuse to bring a
        // stopped block screen back to the front, so there must never be one to bring back.
        if (!isChangingConfigurations) finish()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun load() {
        val app = applicationContext
        val p = pkg
        Thread {
            val s = try {
                GuardState.snapshot(app)
            } catch (_: Exception) {
                null
            }
            val unlocked = try {
                GuardPrefs(app).ended || (p.isNotEmpty() && GuardState.unlockedUntil(app, p) > 0)
            } catch (_: Exception) {
                false
            }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (unlocked && wait == null) return@runOnUiThread openApp()
                snap = s
                if (!emergencyOpen && wait == null) render()
            }
        }.start()
    }

    // ---- Actions ----

    private fun goHome() {
        try {
            startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
        }
        finish()
    }

    private fun openApp() {
        val i = if (pkg.isEmpty()) null else packageManager.getLaunchIntentForPackage(pkg)
        if (i == null) return goHome()
        startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED))
        finish()
    }

    private fun openMain(page: String) {
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(EXTRA_PAGE, page))
        finish()
    }

    private fun openWebApp() {
        startActivity(Intent(this, WebAppActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    private fun openPackage(p: String) {
        val i = packageManager.getLaunchIntentForPackage(p) ?: return
        startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    private fun startWindow() {
        Thread {
            val w = GuardState.startWindow(applicationContext)
            runOnUiThread {
                if (w.state == GuardRules.WindowState.ACTIVE) openApp() else load()
            }
        }.start()
    }

    private fun startWait() {
        val s = snap ?: return
        val reason = reasonDraft.trim()
        if (reason.length < GuardRules.MIN_REASON_CHARS) return
        wait = Wait(reason, s.nextWaitMs, SystemClock.elapsedRealtime())
        notice = null
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        render()
        handler.post(tick)
    }

    private fun cancelWait() {
        val w = wait ?: return
        wait = null
        handler.removeCallbacks(tick)
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        GuardState.logCancelledPass(this, pkg, w.reason, w.waitMs, SystemClock.elapsedRealtime() - w.startedAt)
        emergencyOpen = false
        render()
    }

    private fun finishWait(w: Wait) {
        wait = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        GuardState.grantPass(this, pkg, w.reason, w.waitMs)
        openApp()
    }

    // ---- UI ----

    private fun render() {
        applyPalette()
        content.removeAllViews()
        countdown = null
        progress = null
        val s = snap
        val minutes = GuardPrefs(this).windowMinutes

        content.add(text("JAPAN QUEST", 12f, pal.inkFaint, bold = true).apply { letterSpacing = 0.12f }, bottom = 10)
        content.add(text("$label is resting", 30f, pal.ink, serif = true), bottom = 8)
        if (s == null) {
            content.add(text(" ", 16f, pal.inkSoft))
            return
        }
        content.add(text(subtitle(s, minutes), 16f, pal.inkSoft), bottom = 20)

        val prefs = GuardPrefs(this)
        if (wait == null && !prefs.ended && TripEnd.eligible(prefs.tripEnd, System.currentTimeMillis(), java.time.ZoneId.systemDefault())) {
            content.add(tripEndCard(), bottom = 16)
        }

        if (s.window.state == GuardRules.WindowState.AVAILABLE && wait == null) {
            content.add(button("Start my $minutes minutes", primary = true) { startWindow() }, bottom = 6)
            content.add(text("One window a day for all blocked apps, running from when you start it.", 13f, pal.inkFaint), bottom = 20)
        }

        val strict = s.window.state == GuardRules.WindowState.STRICT
        if (!strict) content.add(sitCard(s), bottom = 16)
        if (wait == null) content.add(insteadCard(), bottom = 16)
        if (!strict) content.add(emergencyCard(s), bottom = 24)
        if (wait == null) content.add(button("Go to the home screen", primary = false) { goHome() })
    }

    private fun subtitle(s: Snapshot, minutes: Int): String {
        val opens = timeOf(s.window.opensAt)
        return when (s.window.state) {
            GuardRules.WindowState.NEEDS_SIT -> "Your $minutes minutes open after today's sit, from $opens."
            GuardRules.WindowState.TOO_EARLY -> "Sit done. Your $minutes minutes open at $opens."
            GuardRules.WindowState.AVAILABLE -> "Your $minutes minutes are ready when you are."
            GuardRules.WindowState.ACTIVE -> "Your $minutes minutes are running."
            GuardRules.WindowState.USED -> "You've had today's $minutes minutes. A new day starts at 04:00."
            GuardRules.WindowState.TOO_LATE -> "The window closes for starting at ${timeOf(s.window.latestAt)}. Tomorrow evening it's back."
            GuardRules.WindowState.STRICT -> "On this device it stays closed. That's what this device is for."
        }
    }

    /** From 04:00 on the trip's last day: end the guard here, at once. */
    private fun tripEndCard(): View {
        val c = card()
        c.add(text("THE TRIP IS OVER", 12f, pal.inkFaint, bold = true).apply { letterSpacing = 0.08f }, bottom = 6)
        c.add(text("End the guard?", 19f, pal.ink, serif = true), bottom = 4)
        c.add(text("Blocking stops and Settings is yours again. Your logs and the album stay. No 24 hours today.", 14f, pal.inkSoft), bottom = 12)
        c.add(button("End the guard now", primary = true) { endGuard() })
        return c
    }

    private fun endGuard() {
        Thread {
            val ok = runCatching { Changes.endTrip(applicationContext) }.getOrDefault(false)
            runOnUiThread { if (ok) openApp() else load() }
        }.start()
    }

    private fun sitCard(s: Snapshot): View {
        val c = card()
        c.add(text("TODAY'S SIT", 12f, pal.inkFaint, bold = true).apply { letterSpacing = 0.08f }, bottom = 6)
        if (s.sit.sat) {
            c.add(text("Done · ${s.sit.detail ?: ""}", 16f, pal.matcha, bold = true))
            return c
        }
        val got = s.sit.autoMs / 60_000
        val need = s.sit.thresholdMs / 60_000
        c.add(text("Not yet", 16f, pal.ink, bold = true), bottom = 2)
        c.add(text(if (got > 0) "$got of $need minutes in your meditation app so far." else "$need minutes in your meditation app, the in-app timer, or a sit without the phone.", 14f, pal.inkSoft), bottom = 12)
        if (wait != null) return c
        c.add(button("Start a sit", primary = s.window.state == GuardRules.WindowState.NEEDS_SIT) { openMain("sit") }, bottom = 4)
        for (p in GuardPrefs(this).meditationPackages.sorted()) {
            if (packageManager.getLaunchIntentForPackage(p) == null) continue
            c.add(linkButton("Open ${Apps.label(this, p)}") { openPackage(p) })
        }
        return c
    }

    private fun insteadCard(): View {
        val c = card()
        c.add(text("INSTEAD, MAYBE", 12f, pal.inkFaint, bold = true).apply { letterSpacing = 0.08f }, bottom = 10)
        val flow = FlowLayout(this, dp(8))
        val prefs = GuardPrefs(this)
        for (item in prefs.instead) {
            flow.addView(chip(item.text) {
                // A linked app opens, unless it has been blocked since or is gone.
                val app = item.pkg?.takeIf {
                    it != packageName && packageManager.getLaunchIntentForPackage(it) != null && !Blocklist.isBlocked(this, it, prefs)
                }
                when {
                    app != null -> openPackage(app)
                    item.text.contains("quest", ignoreCase = true) -> openMain("today")
                    else -> goHome()
                }
            })
        }
        c.add(flow, bottom = 6)
        // A blocked browser: the allowed sites (jpdb) still open in their own screen.
        if (pkg in Blocklist.browsersCached(this)) {
            val site = GuardPrefs(this).allowedDomains.sorted().let { d -> d.firstOrNull { it == "jpdb.io" } ?: d.firstOrNull() }
            if (site != null) c.add(linkButton("Open $site") { openWebApp() })
        }
        c.add(linkButton("Edit this list") { openMain("guardSettings") })
        return c
    }

    private fun emergencyCard(s: Snapshot): View {
        val c = card()
        val w = wait
        val waitText = duration(s.nextWaitMs)
        if (w != null) {
            c.add(text("Waiting for your pass", 16f, pal.ink, bold = true), bottom = 8)
            countdown = text(clock(w.waitMs - (SystemClock.elapsedRealtime() - w.startedAt)), 44f, pal.indigo, serif = true).also { c.add(it, bottom = 8) }
            progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 1000
                progressTintList = android.content.res.ColorStateList.valueOf(pal.indigo)
            }.also { c.add(it, bottom = 10) }
            c.add(text("“${w.reason}”", 14f, pal.inkSoft), bottom = 6)
            c.add(text("Stay on this screen. Leaving it cancels the pass. Then $label opens for 5 minutes.", 13f, pal.inkFaint), bottom = 10)
            c.add(linkButton("Cancel") { cancelWait() })
            return c
        }
        notice?.let { c.add(text(it, 14f, pal.inkSoft), bottom = 8) }
        if (!emergencyOpen) {
            c.add(linkButton("I actually need it now") {
                emergencyOpen = true
                render()
            })
            return c
        }
        c.add(text("What do you need it for?", 16f, pal.ink, bold = true), bottom = 8)
        val start = button("Start the $waitText wait", primary = true) { startWait() }
        val input = EditText(this).apply {
            setText(reasonDraft)
            setSelection(reasonDraft.length)
            hint = "e.g. Check the ferry timetable"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 2
            textSize = 16f
            setTextColor(pal.ink)
            setHintTextColor(pal.inkFaint)
            background = rounded(pal.field, pal.line, 10)
            setPadding(dp(12), dp(10), dp(12), dp(10))
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun afterTextChanged(e: Editable?) {
                    reasonDraft = e?.toString() ?: ""
                    enable(start, reasonDraft.trim().length >= GuardRules.MIN_REASON_CHARS)
                }
            })
        }
        c.add(input, bottom = 6)
        val nth = s.passesToday + 1
        c.add(text("At least ${GuardRules.MIN_REASON_CHARS} characters. Pass $nth today: a $waitText wait, then $label opens for 5 minutes. Every pass is logged.", 13f, pal.inkFaint), bottom = 12)
        enable(start, reasonDraft.trim().length >= GuardRules.MIN_REASON_CHARS)
        c.add(start, bottom = 4)
        c.add(linkButton("Never mind") {
            emergencyOpen = false
            render()
        })
        input.requestFocus()
        return c
    }

    // ---- View helpers ----

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun LinearLayout.add(v: View, bottom: Int = 0) {
        addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(bottom)
        })
    }

    private fun text(s: String, size: Float, color: Int, bold: Boolean = false, serif: Boolean = false) = TextView(this).apply {
        text = s
        textSize = size
        setTextColor(color)
        typeface = Typeface.create(if (serif) Typeface.SERIF else Typeface.DEFAULT, if (bold) Typeface.BOLD else Typeface.NORMAL)
        setLineSpacing(0f, 1.15f)
    }

    private fun rounded(fill: Int, stroke: Int?, radius: Int) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(1), stroke)
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(pal.paper, pal.line, 16)
        setPadding(dp(18), dp(16), dp(18), dp(16))
    }

    private fun button(label: String, primary: Boolean, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 16f
        stateListAnimator = null
        setTextColor(if (primary) pal.onIndigo else pal.indigo)
        background = rounded(if (primary) pal.indigo else Color.TRANSPARENT, if (primary) null else pal.indigo, 12)
        minHeight = dp(52)
        setOnClickListener { onClick() }
    }

    private fun linkButton(label: String, onClick: () -> Unit) = TextView(this).apply {
        text = label
        textSize = 15f
        setTextColor(pal.indigo)
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        setPadding(0, dp(10), 0, dp(10))
        isClickable = true
        isFocusable = true
        setOnClickListener { onClick() }
    }

    private fun chip(label: String, onClick: () -> Unit) = TextView(this).apply {
        text = label
        textSize = 14f
        setTextColor(pal.ink)
        background = rounded(pal.washi, pal.line, 18)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        gravity = Gravity.CENTER
        isClickable = true
        setOnClickListener { onClick() }
    }

    private fun enable(b: Button, on: Boolean) {
        b.isEnabled = on
        b.alpha = if (on) 1f else 0.4f
    }

    private fun timeOf(ms: Long): String = if (ms <= 0) "" else DateFormat.getTimeFormat(this).format(Date(ms))

    private fun clock(ms: Long): String {
        val s = max(0L, (ms + 999) / 1000)
        return "%d:%02d".format(s / 60, s % 60)
    }

    private fun duration(ms: Long): String {
        val m = ms / 60_000
        return if (m < 1) "${ms / 1000}-second" else "$m-minute"
    }

    /** Wraps chips onto as many rows as needed. */
    private class FlowLayout(ctx: Context, private val gap: Int) : ViewGroup(ctx) {
        override fun onMeasure(widthSpec: Int, heightSpec: Int) {
            val maxW = MeasureSpec.getSize(widthSpec) - paddingLeft - paddingRight
            var x = 0
            var y = 0
            var rowH = 0
            for (i in 0 until childCount) {
                val c = getChildAt(i)
                c.measure(MeasureSpec.makeMeasureSpec(maxW, MeasureSpec.AT_MOST), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED))
                if (x > 0 && x + c.measuredWidth > maxW) {
                    x = 0
                    y += rowH + gap
                    rowH = 0
                }
                x += c.measuredWidth + gap
                rowH = max(rowH, c.measuredHeight)
            }
            setMeasuredDimension(MeasureSpec.getSize(widthSpec), y + rowH + paddingTop + paddingBottom)
        }

        override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
            val maxW = r - l - paddingLeft - paddingRight
            var x = 0
            var y = 0
            var rowH = 0
            for (i in 0 until childCount) {
                val c = getChildAt(i)
                if (x > 0 && x + c.measuredWidth > maxW) {
                    x = 0
                    y += rowH + gap
                    rowH = 0
                }
                c.layout(paddingLeft + x, paddingTop + y, paddingLeft + x + c.measuredWidth, paddingTop + y + c.measuredHeight)
                x += c.measuredWidth + gap
                rowH = max(rowH, c.measuredHeight)
            }
        }
    }

    companion object {
        const val EXTRA_PKG = "pkg"
        const val EXTRA_PAGE = "page"

        /** The blocked package the block screen is showing right now, if it is in front. */
        @Volatile var visibleFor: String? = null

        /** When it last became visible (elapsedRealtime), for the service's diagnostics. */
        @Volatile var visibleAt = 0L

        /** The app whose pass was cancelled by leaving the screen, and when. */
        @Volatile private var passLeft: Pair<String, Long>? = null

        /** Daytime colours, for the other native screens (jpdb, trip book). */
        val WASHI = Palette.DAY.washi
        val INDIGO = Palette.DAY.indigo
    }
}
