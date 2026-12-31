package io.github.davidverduin.ogaspendio

import android.os.Bundle
import android.os.SystemClock
import androidx.activity.OnBackPressedCallback
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    /** Lo pone `ScreenPlugin` cuando la interfaz ya se ve. */
    var painted = false

    /** Falso si Android había cerrado la aplicación por su cuenta y se está volviendo a ella: lo que se abrió entonces ya se atendió. */
    var fresh = true
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        fresh = savedInstanceState == null
        // La pantalla de arranque se queda hasta que hay algo que enseñar: sin esto, entre medias se ve la pantalla vacía.
        val start = SystemClock.uptimeMillis()
        installSplashScreen().setKeepOnScreenCondition { !painted && SystemClock.uptimeMillis() - start < 5000 }
        registerPlugin(ScreenPlugin::class.java)
        registerPlugin(VersionPlugin::class.java)
        registerPlugin(FilesPlugin::class.java)
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() = back() })
    }

    /** «Atrás» lo decide la interfaz (`app.ts`): cierra lo último que se abrió o vuelve de pantalla. En la principal deja la aplicación en segundo plano, como el botón de inicio: nunca la cierra. */
    private fun back() {
        val web = bridge.webView
        web.evaluateJavascript("window.ogaBack?.()") { done -> if (done != "\"hecho\"") { if (done == "\"atras\"" && web.canGoBack()) web.goBack() else moveTaskToBack(true) } }
    }
}
