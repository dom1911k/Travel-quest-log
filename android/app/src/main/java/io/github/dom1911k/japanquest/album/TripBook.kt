package io.github.dom1911k.japanquest.album

import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import io.github.dom1911k.japanquest.guard.BlockActivity
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** The trip book on disk: index.html plus images/, in the cache (rebuilt each time). */
object TripBook {
    fun dir(ctx: Context) = File(ctx.cacheDir, "tripbook")

    const val LARGE_SIDE = 1200

    /**
     * Writes the page and the photos it uses: [large] ones (the cover and each day's big photo)
     * at 1200 px into images/, [small] ones (grids) at thumbnail size into images/small/.
     */
    fun write(ctx: Context, html: String, large: List<String>, small: List<String>, progress: (Int, Int) -> Unit = { _, _ -> }): File {
        val dir = dir(ctx)
        dir.deleteRecursively()
        val img = File(dir, "images").also { it.mkdirs() }
        val smallDir = File(img, "small").also { it.mkdirs() }
        File(dir, "index.html").writeText(html)
        val jobs = large.map { it to true } + small.map { it to false }
        jobs.forEachIndexed { i, (path, big) ->
            val name = File(path).name
            if (path.startsWith("photos/") && !name.contains("..") && !path.removePrefix("photos/").contains('/')) {
                val src = File(ctx.filesDir, path)
                if (src.exists()) {
                    runCatching {
                        if (big) {
                            PhotoStore.scaledCopy(src, File(img, name), LARGE_SIDE, 80)
                        } else {
                            val thumb = File(ctx.filesDir, PhotoStore.thumbFor(path)!!)
                            if (thumb.exists()) thumb.copyTo(File(smallDir, name), overwrite = true)
                            else PhotoStore.scaledCopy(src, File(smallDir, name), PhotoStore.THUMB_SIDE, 78)
                        }
                    }
                }
            }
            progress(i + 1, jobs.size)
        }
        return dir
    }

    fun zip(ctx: Context, name: String): File {
        val dir = dir(ctx)
        val out = File(ctx.cacheDir, "$name.zip")
        ZipOutputStream(out.outputStream().buffered()).use { zip ->
            dir.walkTopDown().filter { it.isFile }.forEach { f ->
                zip.putNextEntry(ZipEntry("$name/${f.relativeTo(dir).path}"))
                f.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
        }
        return out
    }
}

/** Shows the trip book, with Save as PDF (the system print dialog) and Share (a zip). */
class TripBookActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private var loaded = false
    private val title get() = intent.getStringExtra(EXTRA_TITLE) ?: "Trip book"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BlockActivity.WASHI)
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(4), dp(8), dp(4))
        }
        bar.addView(action("Close") { finish() })
        bar.addView(
            TextView(this).apply {
                text = title
                setTextColor(0xFF22201C.toInt())
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
                typeface = Typeface.create(Typeface.SERIF, Typeface.NORMAL)
                setSingleLine()
                gravity = Gravity.CENTER
            },
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f),
        )
        bar.addView(action("Share") { share() })
        bar.addView(action("Save as PDF") { print() })
        root.addView(bar)

        web = WebView(this)
        with(web.settings) {
            javaScriptEnabled = false
            allowFileAccess = true // the book's own images/ next to it
            allowContentAccess = false
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                loaded = true
            }
        }
        root.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        web.loadUrl(File(TripBook.dir(this), "index.html").toURI().toString())
    }

    private fun action(label: String, onClick: () -> Unit) = TextView(this).apply {
        text = label
        setTextColor(BlockActivity.INDIGO)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(10), dp(12), dp(10), dp(12))
        setOnClickListener { onClick() }
    }

    private fun print() {
        if (!loaded) return Toast.makeText(this, "Still laying out the book…", Toast.LENGTH_SHORT).show()
        val pm = getSystemService(PrintManager::class.java)
        val job = title
        pm.print(job, web.createPrintDocumentAdapter(job), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
    }

    private fun share() {
        Thread {
            try {
                val zip = TripBook.zip(this, "japan-quest-trip-book")
                val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", zip)
                val send = Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                runOnUiThread { startActivity(Intent.createChooser(send, "Share the trip book")) }
            } catch (e: Exception) {
                runOnUiThread { Toast.makeText(this, "Couldn't pack the book: ${e.message}", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    companion object {
        const val EXTRA_TITLE = "title"
    }
}
