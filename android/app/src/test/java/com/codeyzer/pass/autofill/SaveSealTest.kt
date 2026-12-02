package com.codeyzer.pass.autofill

import com.codeyzer.pass.TestData
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPair
import java.security.spec.ECPrivateKeySpec
import java.util.Base64

/**
 * Bekleyen kayıt mührü: servis mühürler, çekirdek açar (src/core/crypto/sealedBox.ts). İki taraf aynı örneklere uyar
 * (test-verileri/otomatik-doldurma-kaydi/muhur.json; node:crypto ile, iki gerçeklemeden bağımsız üretildi). Açmayı
 * çekirdeğin testi sınar; burada aynı geçici anahtar ve iv ile birebir aynı kutunun üretildiği.
 */
class SaveSealTest {
    private val vectors = TestData.json("otomatik-doldurma-kaydi/muhur.json")
    private val recipient = vectors.getJSONObject("recipient").getString("publicKey")

    @Test
    fun `aynı geçici anahtar ve iv ile örnekteki kutuyu üretmeli`() {
        val cases = vectors.getJSONArray("cases")
        assertEquals(3, cases.length())
        for (index in 0 until cases.length()) {
            val case = cases.getJSONObject(index)
            val sealed = SaveSeal.seal(
                case.getString("plaintext").toByteArray(Charsets.UTF_8),
                recipient,
                ephemeral = keyPair(case.getJSONObject("ephemeral")),
                iv = decode(case.getString("iv")),
            )
            val expected = case.getJSONObject("sealed")
            assertEquals(case.getString("name"), expected.getString("epk"), sealed.getString("epk"))
            assertEquals(case.getString("name"), expected.getString("ct"), sealed.getString("ct"))
        }
    }

    @Test
    fun `rastgele geçici anahtarla her kutu ayrı olmalı, epk sıkıştırılmamış nokta, ct iv ve etiketle`() {
        val plaintext = "{\"kind\":\"giris\"}".toByteArray(Charsets.UTF_8)
        val first = SaveSeal.seal(plaintext, recipient)
        val second = SaveSeal.seal(plaintext, recipient)
        assertNotEquals(first.getString("epk"), second.getString("epk"))
        val epk = decode(first.getString("epk"))
        assertEquals(65, epk.size)
        assertEquals(4.toByte(), epk[0])
        assertEquals(12 + plaintext.size + 16, decode(first.getString("ct")).size)
    }

    @Test(expected = IllegalArgumentException::class)
    fun `alıcının anahtarı ham P-256 noktası değilse mühürlememeli`() {
        SaveSeal.seal(byteArrayOf(1), Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(33) { 2 }))
    }

    private fun keyPair(ephemeral: JSONObject): KeyPair {
        val public = SaveSeal.publicKey(decode(ephemeral.getString("publicKey")))
        val private = KeyFactory.getInstance("EC").generatePrivate(ECPrivateKeySpec(BigInteger(1, decode(ephemeral.getString("privateKey"))), SaveSeal.P256))
        return KeyPair(public, private)
    }

    private fun decode(text: String): ByteArray = Base64.getUrlDecoder().decode(text)
}
