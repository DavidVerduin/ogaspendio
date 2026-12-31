package ayudante

import android.app.Instrumentation
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.MatrixCursor
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.util.Base64
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private val read = CountDownLatch(1)

/**
 * Hace de aplicación del banco: entrega un fichero suyo a la que se elija, con permiso solo para leer ese. Desde la línea de órdenes no se puede imitar: no da el permiso al compartir.
 * Uso: am instrument -w -e action VIEW|SEND|CHOOSER (con el último, Android pregunta) -e name extracto.csv -e data <base64> io.github.davidverduin.ogaspendio.ayudante/ayudante.Share
 */
class Share : Instrumentation() {
    private lateinit var args: Bundle
    override fun onCreate(arguments: Bundle) { super.onCreate(arguments); args = arguments; start() }

    override fun onStart() {
        val name = args.getString("name")!!; File(targetContext.cacheDir, name).writeBytes(Base64.decode(args.getString("data") ?: "", Base64.DEFAULT))
        val uri = Uri.parse("content://${targetContext.packageName}.banco/$name"); val action = args.getString("action")
        val give = (if (action == "VIEW") Intent(Intent.ACTION_VIEW).setDataAndType(uri, "text/csv") else Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (action != "CHOOSER") give.setPackage(targetContext.packageName.removeSuffix(".ayudante"))
        targetContext.startActivity((if (action == "CHOOSER") Intent.createChooser(give, null) else give).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        // Al terminar, Android retira los permisos que dio: se espera a que lo hayan leído.
        read.await(20, TimeUnit.SECONDS); Thread.sleep(300); finish(0, Bundle())
    }
}

/** El fichero, servido como lo hace cualquier aplicación. */
class Bank : ContentProvider() {
    private fun file(uri: Uri) = File(context!!.cacheDir, uri.lastPathSegment!!)
    override fun onCreate() = true
    override fun getType(uri: Uri) = "text/csv"
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY).also { read.countDown() }
    override fun query(uri: Uri, projection: Array<String>?, selection: String?, selectionArgs: Array<String>?, sortOrder: String?) = MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)).apply { addRow(arrayOf(file(uri).name, file(uri).length())) }
    override fun insert(uri: Uri, values: ContentValues?) = null
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<String>?) = 0
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<String>?) = 0
}
