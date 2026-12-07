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
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

/**
 * A browser for a few allowed sites only (jpdb.io by default), so reviewing vocabulary works while
 * Chrome is blocked. Anything outside the allowlist does not open. Has its own launcher icon.
 */
class WebAppActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var swipe: SwipeRefreshLayout
    private var domains: Set<String> = emptySet()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        domains = GuardPrefs(this).allowedDomains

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
        val host = uri.host?.lowercase() ?: return false
        return domains.any { host == it || host.endsWith(".$it") }
    }

    private fun allowedOrSay(uri: Uri): Boolean = allowed(uri).also { if (!it) say(uri) }

    private fun say(uri: Uri) {
        Toast.makeText(this, "Not allowed here: ${uri.host ?: uri.scheme}", Toast.LENGTH_SHORT).show()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_URL = "url"
    }
}
