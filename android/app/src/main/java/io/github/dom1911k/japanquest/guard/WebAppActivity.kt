package io.github.dom1911k.japanquest.guard

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

/**
 * jpdb (and any other allowed site) while the browsers are blocked. Has its own launcher icon.
 *
 * By default it opens a Chrome Custom Tab: Chrome's own login, so "Sign in with Google" works (Google
 * refuses sign-in inside embedded web views). The guard lets the tab through only while its toolbar
 * shows an allowed site or Google's sign-in (see [WebHosts]). With [EXTRA_BUILTIN] (or without a
 * Custom Tab browser) it uses its own allowlisted web view instead.
 */
class WebAppActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var swipe: SwipeRefreshLayout
    private var domains: Set<String> = emptySet()
    private var builtin = false
    private var resumes = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        domains = GuardPrefs(this).allowedDomains
        builtin = intent.getBooleanExtra(EXTRA_BUILTIN, false) || savedInstanceState?.getBoolean(EXTRA_BUILTIN) == true
        if (!builtin) {
            if (savedInstanceState != null) resumes = 1 // the tab is already open above us
            else if (!openTab(intent.getStringExtra(EXTRA_URL)?.takeIf { allowed(Uri.parse(it)) } ?: home())) builtin = true
            if (!builtin) return
        }
        setUpWebView(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        // Back from the Custom Tab: nothing to show underneath.
        if (!builtin && ++resumes >= 2) finish()
    }

    private fun openTab(url: String): Boolean {
        val pkg = listOf("com.android.chrome").firstOrNull { packageManager.getLaunchIntentForPackage(it) != null }
            ?: CustomTabsClient.getPackageName(this, null)
            ?: return false
        return try {
            val colors = CustomTabColorSchemeParams.Builder()
                .setToolbarColor(BlockActivity.WASHI)
                .setNavigationBarColor(BlockActivity.WASHI)
                .build()
            val tab = CustomTabsIntent.Builder()
                .setDefaultColorSchemeParams(colors)
                .setShowTitle(true)
                .setUrlBarHidingEnabled(false) // the guard reads the toolbar
                .setShareState(CustomTabsIntent.SHARE_STATE_OFF)
                .build()
            tab.intent.setPackage(pkg)
            tab.launchUrl(this, Uri.parse(url))
            true
        } catch (_: Exception) {
            false
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView(savedInstanceState: Bundle?) {

        web = WebView(this)
        swipe = SwipeRefreshLayout(this)
        swipe.setColorSchemeColors(BlockActivity.INDIGO)
        swipe.addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        swipe.setOnRefreshListener { web.reload() }
        swipe.setBackgroundColor(BlockActivity.WASHI)
        setContentView(swipe)
        ViewCompat.setOnApplyWindowInsetsListener(swipe) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        CookieManager.getInstance().setAcceptCookie(true)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false // jpdb plays word audio
            setSupportMultipleWindows(false) // target=_blank opens here, through the same check
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                return !allowedOrSay(request.url)
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                // Redirects that never went through shouldOverrideUrlLoading.
                if (!allowed(Uri.parse(url))) {
                    view.stopLoading()
                    say(Uri.parse(url))
                    if (view.canGoBack()) view.goBack() else view.loadUrl(home())
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                swipe.isRefreshing = false
                CookieManager.getInstance().flush()
            }
        }
        // Pull to refresh only from the top of the page.
        swipe.setOnChildScrollUpCallback { _, _ -> web.scrollY > 0 }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(intent.getStringExtra(EXTRA_URL)?.takeIf { allowed(Uri.parse(it)) } ?: home())
    }

    private fun home() = "https://${domains.sorted().firstOrNull { it == "jpdb.io" } ?: domains.sorted().firstOrNull() ?: "jpdb.io"}/"

    private fun allowed(uri: Uri): Boolean {
        if (uri.scheme != "https" && uri.scheme != "http") return uri.toString() == "about:blank"
        val host = uri.host?.lowercase()?.removePrefix("www.") ?: return false
        return domains.any { host == it || host.endsWith(".$it") }
    }

    private fun allowedOrSay(uri: Uri): Boolean = allowed(uri).also { if (!it) say(uri) }

    private fun say(uri: Uri) {
        Toast.makeText(this, "Not allowed here: ${uri.host ?: uri.scheme}", Toast.LENGTH_SHORT).show()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(EXTRA_BUILTIN, builtin)
        if (builtin) web.saveState(outState)
    }

    override fun onPause() {
        if (builtin) CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        if (builtin) web.destroy()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_URL = "url"
        const val EXTRA_BUILTIN = "builtin"
    }
}
