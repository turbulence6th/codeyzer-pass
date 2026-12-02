package com.codeyzer.pass.plugins

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors

/**
 * FileService (Android): iOS'taki FilesPlugin'in sözleşmesi (src/services/files/CapacitorFileService.ts). Yeri ve dosyayı
 * kullanıcı sistemin dosya seçicisinde seçer (ACTION_CREATE_DOCUMENT, ACTION_OPEN_DOCUMENT: cihaz, USB bellek, Drive);
 * uygulama depolama izni istemez, sadece seçilen dosyaya yazar ya da onu okur. Vazgeçilirse saved: false ya da boş cevap.
 */
@CapacitorPlugin(name = "Files")
class FilesPlugin : Plugin() {
    /** USB bellek yavaş olabilir: okuma ve yazma ana iş parçacığında değil. */
    private val io = Executors.newSingleThreadExecutor()

    /**
     * Son kaydedilen dosya (uygulama açıkken): sonraki kaydetme penceresi onun klasöründe açılır, yedekten sonra kaydedilen
     * yedek açıcı yedeğin yanına düşer (YEDEK_VE_KURTARMA.md 3.13). Diske yazılmaz.
     */
    @Volatile
    private var lastSaved: Uri? = null

    companion object {
        /** Açılan dosyanın üst sınırı (src/services/files/FileService.ts › MAX_OPENED_FILE_BYTES). */
        private const val MAX_OPENED_BYTES = 64 * 1024 * 1024
    }

    @PluginMethod
    fun save(call: PluginCall) {
        val name = call.getString("name").orEmpty()
        if (name.isEmpty() || name.length > 100 || name.contains('/') || name.startsWith('.') || call.getString("text") == null) {
            return call.reject("Geçersiz dosya.")
        }
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mimeType") ?: "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, name)
            .apply { lastSaved?.let { putExtra(DocumentsContract.EXTRA_INITIAL_URI, it) } }
        startActivityForResult(call, intent, "afterSavePick")
    }

    @ActivityCallback
    private fun afterSavePick(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("saved", false))
        val bytes = call.getString("text").orEmpty().toByteArray()
        io.execute {
            try {
                write(uri, bytes)
                lastSaved = uri
                call.resolve(JSObject().put("saved", true))
            } catch (error: Exception) {
                // Seçicinin oluşturduğu boş dosya kalmasın
                runCatching { DocumentsContract.deleteDocument(context.contentResolver, uri) }
                call.reject("Dosya yazılamadı.")
            }
        }
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val types = call.getArray("mimeTypes")?.toList<String>().orEmpty()
        // Bazı sağlayıcılar (USB bellek) .json dosyasına başka tür verir; süzgeç birden çok türle kurulur
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(if (types.size == 1) types[0] else "*/*")
            .apply { if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray()) }
        startActivityForResult(call, intent, "afterOpenPick")
    }

    @ActivityCallback
    private fun afterOpenPick(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject())
        io.execute {
            try {
                val (name, size) = describe(uri)
                if (size != null && size > MAX_OPENED_BYTES) return@execute call.reject("Dosya çok büyük.", "buyuk")
                val bytes = checkNotNull(context.contentResolver.openInputStream(uri)) { "Dosya açılamadı." }.use { it.readBytes() }
                if (bytes.size > MAX_OPENED_BYTES) return@execute call.reject("Dosya çok büyük.", "buyuk")
                call.resolve(JSObject().put("name", name).put("text", bytes.toString(Charsets.UTF_8)))
            } catch (error: Exception) {
                call.reject("Dosya okunamadı.")
            }
        }
    }

    private fun write(uri: Uri, bytes: ByteArray) {
        val resolver = context.contentResolver
        // Bazı sağlayıcılar kesme kipini ("wt") desteklemez; seçicinin yeni oluşturduğu dosya zaten boştur
        val stream = runCatching { resolver.openOutputStream(uri, "wt") }.getOrNull() ?: resolver.openOutputStream(uri)
        checkNotNull(stream) { "Dosya açılamadı." }.use { it.write(bytes) }
    }

    /** Seçilen dosyanın görünen adı ve (sağlayıcı biliyorsa) boyutu. */
    private fun describe(uri: Uri): Pair<String, Long?> {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val name = cursor.getString(0) ?: "yedek"
                val size = if (cursor.isNull(1)) null else cursor.getLong(1)
                return name to size
            }
        }
        return "yedek" to null
    }
}
