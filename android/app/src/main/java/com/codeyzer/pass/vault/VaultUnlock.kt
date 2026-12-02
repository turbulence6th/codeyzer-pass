package com.codeyzer.pass.vault

import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.util.concurrent.Executor
import javax.crypto.Cipher

/**
 * Kasa sırrını açar: doğrulama gerekiyorsa BiometricPrompt biyometriyi ya da cihaz kilidini sorar. Uygulamanın kilit açması
 * (KeychainPlugin) ve otomatik doldurma (AutofillActivity) aynı yolu kullanır. Sonuç verildikten sonra kasa kilit ekranı
 * yokken kurulduysa sır doğrulamaya bağlanır (VaultSecrets.afterUnlock; inceleme bulgusu G4).
 */
object VaultUnlock {
    sealed interface Result {
        /** value null: bu adla sır yok. */
        class Opened(val value: String?) : Result
        /** Kullanıcı vazgeçti ya da doğrulanamadı. */
        object Denied : Result
        /** Keystore anahtarı geçersiz (VaultSecrets.InvalidatedException) ya da sır okunamadı. */
        class Failed(val error: Exception) : Result
    }

    /** İş io'da yürür, sonuç io'da verilir; soru gerekirse etkinliğin ana iş parçacığında sorulur. */
    fun open(activity: FragmentActivity, name: String, reason: String, io: Executor, done: (Result) -> Unit) {
        io.execute {
            try {
                val sealed = VaultSecrets.read(activity, name) ?: return@execute done(Result.Opened(null))
                val context = activity.applicationContext
                val after = { value: String, keyRequiresAuthentication: Boolean ->
                    VaultSecrets.afterUnlock(context, name, sealed, value, keyRequiresAuthentication)
                }
                when (val unlock = VaultSecrets.prepare(sealed)) {
                    is VaultSecrets.Unlock.Ready -> {
                        val value = VaultSecrets.open(sealed, unlock.cipher)
                        done(Result.Opened(value))
                        after(value, unlock.keyRequiresAuthentication)
                    }
                    is VaultSecrets.Unlock.PerUse -> ask(activity, reason, unlock.cipher, io, done, { after(it, true) }) { cipher ->
                        VaultSecrets.open(sealed, cipher ?: unlock.cipher)
                    }
                    VaultSecrets.Unlock.TimeBound -> ask(activity, reason, null, io, done, { after(it, true) }) {
                        VaultSecrets.open(sealed, VaultSecrets.preparedAfterAuthentication(sealed))
                    }
                }
            } catch (error: Exception) {
                done(Result.Failed(error))
            }
        }
    }

    /**
     * cipher varsa (her kullanımda doğrulama) BiometricPrompt onu açar; yoksa süreli doğrulamadır, açma işi doğrulamadan
     * sonra yapılır. after: açıldıktan ve sonuç verildikten sonra.
     */
    private fun ask(
        activity: FragmentActivity,
        reason: String,
        cipher: Cipher?,
        io: Executor,
        done: (Result) -> Unit,
        after: (String) -> Unit,
        open: (Cipher?) -> String,
    ) {
        activity.runOnUiThread {
            val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    io.execute {
                        val value = try {
                            open(result.cryptoObject?.cipher)
                        } catch (error: Exception) {
                            return@execute done(Result.Failed(error))
                        }
                        done(Result.Opened(value))
                        after(value)
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    done(Result.Denied)
                }
            })
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle("Codeyzer Pass")
                .setSubtitle(reason)
                .setAllowedAuthenticators(if (cipher != null) BIOMETRIC_STRONG or DEVICE_CREDENTIAL else VaultSecrets.timeBoundAuthenticators())
                .build()
            if (cipher != null) prompt.authenticate(info, BiometricPrompt.CryptoObject(cipher)) else prompt.authenticate(info)
        }
    }
}
