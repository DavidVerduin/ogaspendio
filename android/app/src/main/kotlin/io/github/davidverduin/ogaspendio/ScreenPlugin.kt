package io.github.davidverduin.ogaspendio

import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.WebViewListener
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "Screen")
class ScreenPlugin : Plugin() {
    private var covered = Insets.NONE

    /**
     * La interfaz ocupa la pantalla entera, también detrás de las barras del sistema, en cualquier Android y con cualquier WebView. Capacitor solo lo hace desde Android 15
     * y desde el WebView 140, así que eso suyo está apagado en `capacitor.config.json`: con dos maneras, la del móvil de verdad no sería la que se prueba.
     */
    override fun load() {
        activity.enableEdgeToEdge()
        ViewCompat.setOnApplyWindowInsetsListener(activity.window.decorView, ::fit)
        bridge.webView.setBackgroundColor(ContextCompat.getColor(activity, R.color.fondo))
        bridge.addWebViewListener(object : WebViewListener() {
            override fun onPageCommitVisible(view: WebView, url: String) = tell()
            override fun onPageLoaded(webView: WebView) { (activity as MainActivity).painted = true }
        })
    }

    /** El teclado sí le quita sitio a la interfaz. De lo que tapan las barras solo se le avisa. */
    private fun fit(window: android.view.View, all: WindowInsetsCompat): WindowInsetsCompat {
        val bars = Type.systemBars() or Type.displayCutout(); val keyboard = if (all.isVisible(Type.ime())) all.getInsets(Type.ime()).bottom else 0
        window.setPadding(0, 0, 0, keyboard); covered = all.getInsets(bars).let { Insets.of(it.left, it.top, it.right, maxOf(0, it.bottom - keyboard)) }; tell()
        return WindowInsetsCompat.Builder(all).setInsets(bars, covered).build()
    }

    /** Las mismas variables que pone Capacitor. Las usa `styles.css`. */
    private fun tell() {
        val density = context.resources.displayMetrics.density
        val css = listOf("top" to covered.top, "right" to covered.right, "bottom" to covered.bottom, "left" to covered.left).joinToString("") { (side, px) -> "s.setProperty('--safe-area-inset-$side','${(px / density).toInt()}px');" }
        bridge.webView.evaluateJavascript("{const s=document.documentElement?.style;if(s){$css}}", null)
    }

    /** Los iconos de las barras, claros u oscuros según el tema elegido en la interfaz, que puede no ser el del móvil. La interfaz lo pide nada más arrancar: es el momento seguro de decirle lo que tapan. */
    @PluginMethod
    fun bars(call: PluginCall) {
        val dark = call.getBoolean("dark", false) == true
        activity.runOnUiThread {
            WindowCompat.getInsetsController(activity.window, activity.window.decorView).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
            tell()
            call.resolve()
        }
    }
}
