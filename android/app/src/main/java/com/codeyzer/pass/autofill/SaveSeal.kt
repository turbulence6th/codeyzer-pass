package com.codeyzer.pass.autofill

import org.json.JSONObject
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Otomatik doldurmada kaydedilen parolanın mührü: servis kaydı kasa kilitliyken bu cihazın ECDH P-256 açık anahtarına
 * mühürler, çekirdek kasa açılınca açar (src/core/crypto/sealedBox.ts › openBox). Bekleyen parola kilit açılmadan okunamaz:
 * doğrulamasız Keystore anahtarıyla (VaultSecrets.sealBackground) şifrelenseydi uygulamanın kimliğiyle çalışan her kod
 * açabilirdi. Gönderen doğrulaması yok: kutuyu yalnız bu cihazın servisi yazar.
 *   es = ECDH(geçici, alıcı); anahtar = HKDF-SHA256(es, boş tuz, ["codeyzer-autofill-save", epk, alıcı], 32 bayt)
 *   ct = iv(12) || AES-256-GCM(anahtar, iv, içerik, aad = ["codeyzer-autofill-save", epk])
 * Biçim diller arası örneklerle sabittir (test-verileri/otomatik-doldurma-kaydi/muhur.json).
 */
object SaveSeal {
    const val CONTEXT = "codeyzer-autofill-save"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private const val COORDINATE_BYTES = 32
    private val random = SecureRandom()
    private val base64 = Base64.getUrlEncoder().withoutPadding()

    val P256: ECParameterSpec by lazy {
        AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
    }

    /** İçeriği alıcının ham açık anahtarına (base64url) mühürler: { epk, ct }. Geçici anahtar ve iv yalnız sınamada verilir. */
    fun seal(plaintext: ByteArray, recipient: String, ephemeral: KeyPair = generate(), iv: ByteArray = ByteArray(IV_BYTES).also(random::nextBytes)): JSONObject {
        val recipientKey = publicKey(Base64.getUrlDecoder().decode(recipient))
        val epk = base64.encodeToString(raw(ephemeral.public as ECPublicKey))
        val es = KeyAgreement.getInstance("ECDH").run {
            init(ephemeral.private)
            doPhase(recipientKey, true)
            generateSecret()
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(hkdf(es, label(epk, recipient)), "AES"), GCMParameterSpec(TAG_BITS, iv))
            updateAAD(label(epk))
        }
        return JSONObject().put("epk", epk).put("ct", base64.encodeToString(iv + cipher.doFinal(plaintext)))
    }

    /** Ham (sıkıştırılmamış, 65 bayt) P-256 açık anahtarı; değilse IllegalArgumentException. */
    fun publicKey(raw: ByteArray): ECPublicKey {
        require(raw.size == 1 + 2 * COORDINATE_BYTES && raw[0] == 4.toByte()) { "P-256 açık anahtarı değil" }
        val point = ECPoint(BigInteger(1, raw.copyOfRange(1, 33)), BigInteger(1, raw.copyOfRange(33, 65)))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, P256)) as ECPublicKey
    }

    private fun generate(): KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()

    private fun raw(key: ECPublicKey): ByteArray = byteArrayOf(4) + fixed(key.w.affineX) + fixed(key.w.affineY)

    /** Koordinat 32 bayt, başta sıfırlarla (BigInteger işaret baytı ekleyebilir ya da kısa verebilir). */
    private fun fixed(value: BigInteger): ByteArray {
        val bytes = value.toByteArray()
        return when {
            bytes.size == COORDINATE_BYTES -> bytes
            bytes.size > COORDINATE_BYTES -> bytes.copyOfRange(bytes.size - COORDINATE_BYTES, bytes.size)
            else -> ByteArray(COORDINATE_BYTES - bytes.size) + bytes
        }
    }

    /** Bağlam dizisi, çekirdeğin canonicalJson'ıyla aynı yazım (base64url karakterleri kaçış istemez). */
    private fun label(vararg parts: String): ByteArray =
        (listOf(CONTEXT) + parts).joinToString(",", "[", "]") { "\"$it\"" }.toByteArray(Charsets.UTF_8)

    /** HKDF-SHA256 (RFC 5869), boş tuz (HashLen sıfır baytla aynı), 32 baytlık tek blok. */
    private fun hkdf(ikm: ByteArray, info: ByteArray): ByteArray {
        val prk = Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(ByteArray(32), "HmacSHA256"))
            doFinal(ikm)
        }
        return Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(prk, "HmacSHA256"))
            update(info)
            update(1)
            doFinal()
        }
    }
}
