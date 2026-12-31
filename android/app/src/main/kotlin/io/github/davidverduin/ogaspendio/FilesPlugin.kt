package io.github.davidverduin.ogaspendio

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.IntentCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream

private const val MAX = 15_000_000 // un extracto de años ocupa menos de un mega

/** Ficheros. Los que otra aplicación abre o comparte con esta, y los que se guardan: dentro de la aplicación una descarga del navegador no hace nada, así que se usa el selector de Android. */
@CapacitorPlugin(name = "Files")
class FilesPlugin : Plugin() {
    override fun load() { if ((activity as MainActivity).fresh) take(activity.intent) }

    override fun handleOnNewIntent(intent: Intent) = take(intent)

    /** Se entrega una sola vez: Android vuelve a dar el mismo fichero al abrir desde las recientes. La interfaz puede no haber cargado aún, así que espera a que lo pida. */
    private fun take(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val from = when (intent.action) { Intent.ACTION_VIEW -> intent.data; Intent.ACTION_SEND -> IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java); else -> null } ?: return
        intent.setAction(Intent.ACTION_MAIN).setDataAndType(null, null).removeExtra(Intent.EXTRA_STREAM)
        if (from.scheme != "content") return // solo lo que otra aplicación entrega a propósito, nunca una ruta de este móvil
        execute {
            val out = JSObject().put("name", nameOf(from))
            try { read(from)?.let { out.put("data", Base64.encodeToString(it, Base64.NO_WRAP)) } ?: out.put("error", "grande") } catch (_: Exception) { out.put("error", "fallo") }
            notifyListeners("file", out, true)
        }
    }

    private fun nameOf(uri: Uri) = try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: Exception) { null } ?: "el fichero"

    /** Nada si pasa del tope. */
    private fun read(uri: Uri): ByteArray? = (context.contentResolver.openInputStream(uri) ?: error("sin acceso")).use { from ->
        val out = ByteArrayOutputStream(); val part = ByteArray(65_536); var n = from.read(part)
        while (n >= 0 && out.size() <= MAX) { out.write(part, 0, n); n = from.read(part) }
        out.takeIf { it.size() <= MAX }?.toByteArray()
    }

    @PluginMethod
    fun save(call: PluginCall) {
        val ask = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("type")).putExtra(Intent.EXTRA_TITLE, call.getString("name"))
        startActivityForResult(call, ask, "saved")
    }

    /** Cancelar no es un fallo: contesta que no se ha guardado. */
    @ActivityCallback
    private fun saved(call: PluginCall?, result: ActivityResult) {
        call ?: return
        val to = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK } ?: return call.resolve(JSObject().put("saved", false))
        execute { // fuera del hilo de la interfaz: el sitio elegido puede ser una nube
            try {
                (context.contentResolver.openOutputStream(to, "wt") ?: error("sin acceso")).use { it.write((call.getString("text") ?: "").toByteArray()) }
                call.resolve(JSObject().put("saved", true))
            } catch (e: Exception) { call.reject("No se ha podido guardar el fichero", e) }
        }
    }
}
