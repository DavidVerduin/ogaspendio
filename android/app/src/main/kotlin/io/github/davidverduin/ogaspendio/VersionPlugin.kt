package io.github.davidverduin.ogaspendio

import androidx.core.content.pm.PackageInfoCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Qué número de versión está instalado, para saber si el servidor anuncia una más nueva. */
@CapacitorPlugin(name = "Version")
class VersionPlugin : Plugin() {
    @PluginMethod
    fun get(call: PluginCall) = call.resolve(JSObject().put("code", PackageInfoCompat.getLongVersionCode(context.packageManager.getPackageInfo(context.packageName, 0))))
}
