package com.codeyzer.pass.plugins

import com.codeyzer.pass.vault.VaultFiles
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors

/**
 * StorageService (Android): iOS'taki SharedStoragePlugin'in sözleşmesi (src/services/storage/NativeStorageService.ts).
 * Şifreli depolar anahtar başına bir dosyadır (VaultFiles). Hata olursa başka yere yazılmaz, hata yukarı çıkar.
 */
@CapacitorPlugin(name = "SharedStorage")
class SharedStoragePlugin : Plugin() {
    /** Dosya işleri sırayla: aynı anahtara iki yazma birbirini ezmez. */
    private val io = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun get(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        io.execute {
            try {
                val value = VaultFiles.read(context, key)
                call.resolve(JSObject().apply { if (value != null) put("value", value) })
            } catch (error: Exception) {
                call.reject(error.message ?: "Depo okunamadı.")
            }
        }
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        val value = call.getString("value") ?: return call.reject("Değer gerekli.")
        io.execute {
            try {
                VaultFiles.write(context, key, value)
                call.resolve()
            } catch (error: Exception) {
                call.reject(error.message ?: "Depo yazılamadı.")
            }
        }
    }

    /**
     * Karşılaştırarak yazma (StorageService.replaceItem): dosya hâlâ expected ise value yazılır (yoksa silinir). Arka plan
     * işi (PostaWorker) gelen kutusuna arada mektup eklediyse yazılmaz, uygulama yeniden okur (inceleme bulgusu O3).
     */
    @PluginMethod
    fun replace(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        val value = call.getString("value")
        val expected = call.getString("expected")
        io.execute {
            try {
                call.resolve(JSObject().put("replaced", VaultFiles.replace(context, key, value, expected)))
            } catch (error: Exception) {
                call.reject(error.message ?: "Depo yazılamadı.")
            }
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        io.execute {
            try {
                VaultFiles.remove(context, key)
                call.resolve()
            } catch (error: Exception) {
                call.reject(error.message ?: "Depo silinemedi.")
            }
        }
    }
}
