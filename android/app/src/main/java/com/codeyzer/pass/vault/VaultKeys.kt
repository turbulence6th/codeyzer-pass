package com.codeyzer.pass.vault

import org.json.JSONObject

/**
 * Kasa sırrını saran Keystore anahtarının adı ve mühürlemenin sırası (VaultSecrets).
 *
 * Kasa kilit ekranı yokken kurulduysa anahtar doğrulamasızdır ve sonradan kurulan kilit ekranı onu korumaz (inceleme
 * bulgusu G4): kilit açılışında sır doğrulamaya bağlı yeni bir anahtarla yeniden mühürlenir. Her mühürde anahtar öbür
 * adda yeni üretilir, dosya ona geçtikten sonra eskisi silinir: süreç arada ölse de dosyadaki sır hep var olan bir
 * anahtarla açılır (önceden anahtar aynı adda silinip yeniden üretiliyordu; arada ölen süreç sırrı açılmaz bırakırdı).
 * Dosya anahtarın adını taşır ("a"); önceki sürümün dosyasında yoktur, ilk ad sayılır. Kasa sırrı tektir
 * (codeyzer.anahtarlar): iki ad onun içindir.
 */
object VaultKeys {
    const val FIRST = "codeyzer.kasa"
    const val SECOND = "codeyzer.kasa.2"

    /** Mühürlemenin Keystore ve dosya adımları: VaultSecrets, testlerde bellek. */
    interface Steps {
        /** Mühürlü sır; yoksa null. */
        fun read(): JSONObject?
        fun hasKey(alias: String): Boolean
        /** alias'ta yeni anahtar çifti üretir (varsa eskisi silinir); secure: kullanımı doğrulamaya bağlı. */
        fun generate(alias: String, secure: Boolean)
        /** Değeri alias'taki anahtarla mühürler: dosyanın içeriği ("a" dahil). */
        fun seal(alias: String, value: String): JSONObject
        /** Dosyayı yazar (geçici dosya + yeniden adlandırma: ya eskisi ya yenisi durur). */
        fun write(sealed: JSONObject)
        fun deleteKey(alias: String)
    }

    /** Mühürlü sırrı açacak anahtarın adı. */
    fun aliasOf(sealed: JSONObject): String = if (sealed.optString("a") == SECOND) SECOND else FIRST

    /** Anahtar doğrulamasız ve cihazda artık kilit ekranı var. */
    fun needsProtection(deviceSecure: Boolean, keyRequiresAuthentication: Boolean): Boolean =
        deviceSecure && !keyRequiresAuthentication

    /** Sırrı yeni bir anahtarla mühürler (kasa kurulurken, katılırken). */
    fun seal(steps: Steps, value: String, secure: Boolean) = reseal(steps, steps.read(), value, secure)

    /**
     * Kilit açıldıktan sonra: anahtar doğrulamasızsa ve cihazda kilit ekranı varsa sır doğrulamaya bağlı yeni anahtarla
     * mühürlenir; değilse yarım kalmış bir mühürlemenin eski anahtarı silinir. Açılandan beri sır silindiyse ya da yeniden
     * yazıldıysa dokunulmaz.
     */
    fun afterUnlock(steps: Steps, opened: JSONObject, value: String, deviceSecure: Boolean, keyRequiresAuthentication: Boolean) {
        val current = steps.read() ?: return
        if (!sameSeal(current, opened)) return
        if (needsProtection(deviceSecure, keyRequiresAuthentication)) {
            reseal(steps, current, value, secure = true)
        } else {
            removeOther(steps, aliasOf(current))
        }
    }

    private fun reseal(steps: Steps, current: JSONObject?, value: String, secure: Boolean) {
        val alias = if (current == null) FIRST else other(aliasOf(current))
        steps.generate(alias, secure)
        steps.write(steps.seal(alias, value))
        // Dosya artık yeni anahtarda: öbürü (eski ya da yarım kalmış denemenin anahtarı) bir şey açmaz
        removeOther(steps, alias)
    }

    private fun removeOther(steps: Steps, alias: String) {
        val other = other(alias)
        runCatching { if (steps.hasKey(other)) steps.deleteKey(other) }
    }

    private fun other(alias: String) = if (alias == FIRST) SECOND else FIRST

    /** Her mühürde sarılmış anahtar ve şifreli metin yenidir. */
    private fun sameSeal(a: JSONObject, b: JSONObject) = a.optString("k") == b.optString("k") && a.optString("c") == b.optString("c")
}
