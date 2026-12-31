package ayudante

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Instrumentation
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

/**
 * Todo lo que se lee en pantalla, ventana a ventana. La orden `uiautomator dump` del sistema no sirve: espera a que nada cambie, y un cronómetro cambia siempre.
 * Uso: am instrument -w io.github.davidverduin.ogaspendio.ayudante/ayudante.Screen
 */
class Screen : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }

    override fun onStart() {
        val ui = uiAutomation
        ui.serviceInfo = ui.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS }
        val out = JSONArray()
        for (w in ui.windows) w.root?.let { walk(it, out) }
        finish(0, Bundle().apply { putString("screen", out.toString()) })
    }

    private fun walk(n: AccessibilityNodeInfo, out: JSONArray) {
        if (!n.isVisibleToUser) return
        val text = n.text?.toString() ?: n.contentDescription?.toString()
        if (!text.isNullOrBlank()) { val r = Rect().also(n::getBoundsInScreen); out.put(JSONObject().put("text", text).put("from", n.packageName).put("x", r.centerX()).put("y", r.centerY())) }
        for (i in 0 until n.childCount) n.getChild(i)?.let { walk(it, out) }
    }
}
