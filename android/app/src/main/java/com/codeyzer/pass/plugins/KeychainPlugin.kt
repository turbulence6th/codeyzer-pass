package com.codeyzer.pass.plugins

import com.codeyzer.pass.vault.VaultSecrets
import com.codeyzer.pass.vault.VaultUnlock
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors

/**
 * SecretStore (Android): iOS'taki KeychainPlugin'in sözleşmesi (src/services/secretStore/NativeSecretStore.ts). Anahtarlar
 * Keystore'a bağlı (VaultSecrets); kasa anahtarını okurken BiometricPrompt biyometriyi ya da cihaz kilidini sorar,
 * reddedilirse "reddedildi" koduyla döner. Ağ sırları doğrulamasızdır, sadece adları .ag-sirlari ile biter.
 */
@CapacitorPlugin(name = "Keychain")
class KeychainPlugin : Plugin() {
    /** Keystore ve dosya işleri sırayla, ana iş parçacığı dışında. */
    private val io = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun unlockMethod(call: PluginCall) {
        call.resolve(JSObject().put("method", VaultSecrets.unlockMethod(context)))
    }

    @PluginMethod
    fun get(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        if (call.getBoolean("background", false) == true) {
            if (!key.endsWith(VaultSecrets.BACKGROUND_SUFFIX)) return call.reject("Bu sır doğrulamasız okunamaz.")
            io.execute { settle(call) { VaultSecrets.openBackground(context, key) } }
            return
        }
        val reason = call.getString("reason") ?: "Kasanın kilidini açmak için"
        VaultUnlock.open(activity, key, reason, io) { result ->
            when (result) {
                is VaultUnlock.Result.Opened -> call.resolve(JSObject().apply { result.value?.let { put("value", it) } })
                VaultUnlock.Result.Denied -> call.reject("Kimlik doğrulanamadı.", "reddedildi")
                is VaultUnlock.Result.Failed ->
                    if (result.error is VaultSecrets.InvalidatedException) call.reject(result.error.message, "gecersiz")
                    else call.reject(result.error.message ?: "Anahtar okunamadı.")
            }
        }
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        val value = call.getString("value") ?: return call.reject("Değer gerekli.")
        val background = call.getBoolean("background", false) == true
        if (background && !key.endsWith(VaultSecrets.BACKGROUND_SUFFIX)) return call.reject("Bu sır doğrulamasız yazılamaz.")
        io.execute {
            try {
                if (background) VaultSecrets.sealBackground(context, key, value) else VaultSecrets.seal(context, key, value)
                call.resolve()
            } catch (error: Exception) {
                call.reject(error.message ?: "Anahtar yazılamadı.")
            }
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val key = call.getString("key") ?: return call.reject("Anahtar gerekli.")
        io.execute { settle(call) { VaultSecrets.remove(context, key); null } }
    }

    private fun settle(call: PluginCall, work: () -> String?) {
        try {
            val value = work()
            call.resolve(JSObject().apply { if (value != null) put("value", value) })
        } catch (error: Exception) {
            call.reject(error.message ?: "Anahtar okunamadı.")
        }
    }
}
