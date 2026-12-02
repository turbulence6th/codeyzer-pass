package com.codeyzer.pass.vault

import android.app.KeyguardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.UserNotAuthenticatedException
import android.system.ErrnoException
import android.system.Os
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.PublicKey
import java.security.spec.MGF1ParameterSpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
import javax.crypto.spec.SecretKeySpec

/**
 * Cihaz anahtarları (SecretStore, src/services/secretStore/NativeSecretStore.ts): Android Keystore'daki anahtarlarla
 * şifrelenip uygulamanın yedeklenmeyen klasöründe durur (noBackupFilesDir/sirlar).
 * - Kasa anahtarları: değer rastgele bir AES-256-GCM anahtarıyla şifrelenir, o anahtar Keystore'daki RSA çiftinin açık
 *   anahtarıyla sarılır; yazmak doğrulama istemez. Özel anahtar kullanıcı doğrulamasına bağlıdır (biyometri ya da cihaz
 *   kilidi; API 30 ve sonrasında her kullanımda, öncesinde kısa bir pencerede): doğrulama olmadan anahtar uygulamaya da
 *   gelmez (iOS'taki Anahtar Zinciri öğesi gibi). Anahtarın adı ve mühürlemenin sırası VaultKeys'te: her mühürde anahtar
 *   öbür adda yeni üretilir, eskisi dosya yazıldıktan sonra silinir.
 * - Ağ sırları (.ag-sirlari): doğrulamasız AES anahtarıyla; kasa kilitliyken ve arka planda okunur.
 * Kilit ekranı olmayan cihazda doğrulama istenemez: anahtar doğrulamasız üretilir; kilit ekranı sonradan kurulunca ilk
 * kilit açılışında sır doğrulamaya bağlı yeni anahtarla mühürlenir (inceleme bulgusu G4). Kilit ekranı sonradan
 * kaldırılırsa Keystore doğrulamaya bağlı anahtarı geçersiz kılar: cihaz kasadan çıkarılıp yeniden eşleştirilir.
 */
object VaultSecrets {
    const val BACKGROUND_SUFFIX = ".ag-sirlari"
    private const val STORE = "AndroidKeyStore"
    private const val BACKGROUND_KEY = "codeyzer.arka"
    private const val RSA = "RSA/ECB/OAEPWithSHA-256AndMGF1Padding"
    private const val AES = "AES/GCM/NoPadding"
    /** API 30 öncesi: BiometricPrompt şifreli nesneyle cihaz kilidini birlikte sunamaz; anahtar doğrulamadan sonra bu kadar açık kalır. */
    private const val VALIDITY_SECONDS = 10
    /** Keystore OAEP'de MGF1 için yalnızca SHA-1'i garanti eder. */
    private val OAEP = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)

    class InvalidatedException : Exception(
        "Bu cihazın kilit ekranı değiştiği için anahtarları kullanılamıyor. Cihazı kasadan çıkarıp yeniden eşleştir."
    )

    /** Kilidi açmak için ne hazırlandı. */
    sealed interface Unlock {
        /**
         * Doğrulama gerekmiyor (kilit ekranı yok) ya da süreli doğrulama hâlâ geçerli. keyRequiresAuthentication: anahtar
         * doğrulamaya bağlı mı (değilse ve cihazda artık kilit ekranı varsa açtıktan sonra korumaya alınır: afterUnlock).
         */
        class Ready(val cipher: Cipher, val keyRequiresAuthentication: Boolean) : Unlock
        /** Her kullanımda doğrulama (API 30+): BiometricPrompt bu şifre çözücüyü (Cipher) açar. */
        class PerUse(val cipher: Cipher) : Unlock
        /** Süreli doğrulama (API 30 öncesi): önce sorulur, sonra şifre çözücü hazırlanır. */
        object TimeBound : Unlock
    }

    /** Kilit açarken ne sorulacağı (arayüzdeki "Kilit açma" satırı). */
    fun unlockMethod(context: Context): String {
        if (!context.getSystemService(KeyguardManager::class.java).isDeviceSecure) return "none"
        if (BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) return "passcode"
        val features = context.packageManager
        val finger = features.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
        val face = Build.VERSION.SDK_INT >= 29 && features.hasSystemFeature(PackageManager.FEATURE_FACE)
        return when {
            finger && !face -> "fingerprint"
            face && !finger -> "face"
            else -> "biometric"
        }
    }

    /** Süreli doğrulamada sorulabilenler: API 28–29 güçlü biyometriyle cihaz kilidini birlikte sunamaz. */
    fun timeBoundAuthenticators(): Int = BIOMETRIC_WEAK or DEVICE_CREDENTIAL

    // --- Kasa anahtarları ---

    /** Kasa sırrını yeni bir anahtarla mühürler, doğrulama istemez (anahtar cihazda kilit ekranı varsa doğrulamaya bağlı). */
    @Synchronized
    fun seal(context: Context, name: String, value: String) {
        VaultKeys.seal(steps(context, name), value, isDeviceSecure(context))
    }

    /**
     * Sır açıldıktan sonra: kasa kilit ekranı yokken kurulduysa ve cihazda artık kilit ekranı varsa sır doğrulamaya bağlı
     * yeni anahtarla mühürlenir (inceleme bulgusu G4). Kilit açmayı bekletmemek için sonuç verildikten sonra çağrılır;
     * başarısızsa sır yerinde kalır, sonraki açılış yeniden dener.
     */
    @Synchronized
    fun afterUnlock(context: Context, name: String, opened: JSONObject, value: String, keyRequiresAuthentication: Boolean) {
        runCatching {
            VaultKeys.afterUnlock(steps(context, name), opened, value, isDeviceSecure(context), keyRequiresAuthentication)
        }
    }

    /** Mühürlü kasa sırrı; yoksa null. */
    fun read(context: Context, name: String): JSONObject? {
        return files(context).read(name)?.let(::JSONObject)
    }

    /** Mühürlü sırrı açacak şifre çözücü (Cipher): doğrulama gerekiyorsa nasıl sorulacağıyla birlikte. */
    fun prepare(sealed: JSONObject): Unlock {
        val key = privateKey(VaultKeys.aliasOf(sealed))
        val info = KeyFactory.getInstance(key.algorithm, STORE).getKeySpec(key, KeyInfo::class.java)
        return try {
            val cipher = decryptCipher(key)
            if (info.isUserAuthenticationRequired && info.userAuthenticationValidityDurationSeconds <= 0) {
                Unlock.PerUse(cipher)
            } else {
                Unlock.Ready(cipher, info.isUserAuthenticationRequired)
            }
        } catch (error: UserNotAuthenticatedException) {
            Unlock.TimeBound
        }
    }

    /** Süreli doğrulamadan sonra şifre çözücü. */
    fun preparedAfterAuthentication(sealed: JSONObject): Cipher = decryptCipher(privateKey(VaultKeys.aliasOf(sealed)))

    fun open(sealed: JSONObject, rsa: Cipher): String {
        val key = SecretKeySpec(rsa.doFinal(decode(sealed.getString("k"))), "AES")
        val aes = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, decode(sealed.getString("iv")))) }
        return String(aes.doFinal(decode(sealed.getString("c"))), Charsets.UTF_8)
    }

    // --- Ağ sırları ---

    fun sealBackground(context: Context, name: String, value: String) {
        val aes = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, backgroundKey()) }
        val sealed = aes.doFinal(value.toByteArray(Charsets.UTF_8))
        write(context, name, JSONObject().put("v", 1).put("iv", encode(aes.iv)).put("c", encode(sealed)))
    }

    fun openBackground(context: Context, name: String): String? {
        val sealed = read(context, name) ?: return null
        val aes = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, backgroundKey(), GCMParameterSpec(128, decode(sealed.getString("iv")))) }
        return String(aes.doFinal(decode(sealed.getString("c"))), Charsets.UTF_8)
    }

    fun remove(context: Context, name: String) {
        files(context).remove(name)
    }

    /**
     * Sırrın değişip değişmediğini anlamaya yeter: dosya her yazılışta yenisiyle değişir (geçici dosya + yeniden
     * adlandırma), düğüm numarası, zamanı ve boyu birlikte değişir. Yoksa null.
     */
    fun stamp(context: Context, name: String): String? = try {
        Os.stat(files(context).path(name)).let { "${it.st_ino}:${it.st_mtime}:${it.st_size}" }
    } catch (error: ErrnoException) {
        null
    }

    // --- Keystore ---

    private fun keyStore(): KeyStore = KeyStore.getInstance(STORE).apply { load(null) }

    private fun privateKey(alias: String): PrivateKey =
        keyStore().getKey(alias, null) as? PrivateKey ?: throw IOException("Kasa anahtarı bulunamadı.")

    private fun decryptCipher(key: PrivateKey): Cipher = try {
        Cipher.getInstance(RSA).apply { init(Cipher.DECRYPT_MODE, key, OAEP) }
    } catch (error: KeyPermanentlyInvalidatedException) {
        throw InvalidatedException()
    }

    private fun isDeviceSecure(context: Context) = context.getSystemService(KeyguardManager::class.java).isDeviceSecure

    /** VaultKeys'in adımları: Keystore ve noBackupFilesDir/sirlar'daki dosya. */
    private fun steps(context: Context, name: String) = object : VaultKeys.Steps {
        override fun read(): JSONObject? = this@VaultSecrets.read(context, name)

        override fun hasKey(alias: String): Boolean = keyStore().containsAlias(alias)

        override fun generate(alias: String, secure: Boolean) {
            val store = keyStore()
            if (store.containsAlias(alias)) store.deleteEntry(alias)
            generateVaultKey(alias, secure)
        }

        override fun seal(alias: String, value: String): JSONObject {
            val aesKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
            val aes = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, aesKey) }
            val sealed = aes.doFinal(value.toByteArray(Charsets.UTF_8))
            val wrap = Cipher.getInstance(RSA).apply { init(Cipher.ENCRYPT_MODE, vaultPublicKey(alias), OAEP) }
            return JSONObject().put("v", 1).put("a", alias).put("k", encode(wrap.doFinal(aesKey.encoded)))
                .put("iv", encode(aes.iv)).put("c", encode(sealed))
        }

        override fun write(sealed: JSONObject) = this@VaultSecrets.write(context, name, sealed)

        override fun deleteKey(alias: String) = keyStore().deleteEntry(alias)
    }

    /** Açık anahtar yazılımda kullanılır (sağlayıcı farklarına takılmasın). */
    private fun vaultPublicKey(alias: String): PublicKey {
        val encoded = keyStore().getCertificate(alias).publicKey.encoded
        return KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(encoded))
    }

    private fun generateVaultKey(alias: String, secure: Boolean) {
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_DECRYPT or KeyProperties.PURPOSE_ENCRYPT)
            .setKeySize(2048)
            .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
        if (secure) {
            spec.setUserAuthenticationRequired(true)
            // Yeni parmak izi eklemek anahtarı silmesin (iOS'taki .userPresence gibi)
            spec.setInvalidatedByBiometricEnrollment(false)
            if (Build.VERSION.SDK_INT >= 30) {
                spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
            } else {
                @Suppress("DEPRECATION")
                spec.setUserAuthenticationValidityDurationSeconds(VALIDITY_SECONDS)
            }
        }
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, STORE).apply { initialize(spec.build()) }.generateKeyPair()
    }

    private fun backgroundKey(): SecretKey {
        (keyStore().getKey(BACKGROUND_KEY, null) as? SecretKey)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(BACKGROUND_KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
    }

    // --- Dosyalar ---

    @Volatile
    private var files: KeyFiles? = null

    /**
     * Sırların dosyaları (noBackupFilesDir/sirlar/<ad>.sir): tek kilitle, geçici dosya + yeniden adlandırmayla (KeyFiles).
     * Doldurma ekranı, eklenti ve arka plan işi aynı sırrı aynı anda yazabilir (önerileri doldurma ekranı bağlantıyla,
     * uygulama kilit açılınca yazar); kilitsiz ve sabit adlı geçici dosyada yazmalardan biri kaybolabiliyordu (inceleme
     * bulgusu O13).
     */
    private fun files(context: Context): KeyFiles =
        files ?: synchronized(this) { files ?: KeyFiles(File(context.noBackupFilesDir, "sirlar"), "sir").also { files = it } }

    private fun write(context: Context, name: String, sealed: JSONObject) = files(context).write(name, sealed.toString())

    private fun encode(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun decode(text: String): ByteArray = Base64.decode(text, Base64.NO_WRAP)
}
