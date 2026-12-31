package io.github.davidverduin.ogaspendio

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/** Ficheros. Dentro de la aplicación una descarga del navegador no hace nada, así que se guardan con el selector de Android. */
@CapacitorPlugin(name = "Files")
class FilesPlugin : Plugin() {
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
