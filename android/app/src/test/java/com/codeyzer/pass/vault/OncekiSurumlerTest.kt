package com.codeyzer.pass.vault

import com.codeyzer.pass.TestData
import com.codeyzer.pass.posta.NetworkSecrets
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Önceki sürümlerin donmuş örnekleri (test-verileri/onceki-surumler/<tarih>/; TEST_STRATEJISI.md 9.5): bir sürümün diske
 * yazdıkları. Uygulama üretir (src/__tests__/app/oncekiSurumler.test.ts). Android'in yerel katmanı kasanın kayıtlarını
 * (otomatik doldurma) ve ağ sırlarını (kasa kilitliyken posta) doğrudan okur: her klasörde her cihazın dökümü bu yolla
 * okunur. Zarflar burada açılmaz (Posta.kt). Dökümde anahtarların öneki test platformununki (`test.`), uygulamada `codeyzer.`.
 */
class OncekiSurumlerTest {
    private class Cihaz(val ad: String, val deviceId: String, val platform: String, val depo: JSONObject, val sirlar: JSONObject)

    private class Ornek(val ad: String, val manifest: JSONObject, val cihazlar: List<Cihaz>)

    /** Klasörler örneklerin parçasıdır: hiç yoksa test düşer. */
    private val ornekler: List<Ornek> = run {
        val kok = File(TestData::class.java.getResource("/onceki-surumler")?.toURI() ?: error("Test verisi yok: onceki-surumler"))
        val klasorler = kok.listFiles { dosya -> File(dosya, "manifest.json").isFile }.orEmpty().sortedBy { it.name }
        assertFalse(klasorler.isEmpty())
        klasorler.map { klasor ->
            val manifest = TestData.json("onceki-surumler/${klasor.name}/manifest.json")
            val cihazlar = manifest.getJSONObject("cihazlar")
            Ornek(klasor.name, manifest, cihazlar.keys().asSequence().sorted().map { ad ->
                val bilgi = cihazlar.getJSONObject(ad)
                val dokum = TestData.json("onceki-surumler/${klasor.name}/${bilgi.getString("dosya")}")
                Cihaz(ad, bilgi.getString("deviceId"), bilgi.getString("platform"), dokum.getJSONObject("depo"), dokum.getJSONObject("sirlar"))
            }.toList())
        }
    }

    @Test
    fun `kayıtlar okunmalı, seçilen hesabın parolası çözülmeli`() {
        for (ornek in ornekler) {
            val kayitlar = ornek.manifest.getJSONArray("kayitlar").let { list -> (0 until list.length()).map(list::getJSONObject) }
            for (cihaz in ornek.cihazlar) {
                val ad = "${ornek.ad} ${cihaz.ad}"
                val key = VaultCrypto.localKey(cihaz.sirlar.getString("test.anahtarlar"))
                val records = cihaz.depo.getString("test.kayitlar")
                val liste = VaultCrypto.entries(key, records)
                assertEquals(ad, kayitlar.map { it.getString("servis") }.sorted(), liste.map { it.title }.sorted())
                for (beklenen in kayitlar) {
                    val entry = liste.single { it.title == beklenen.getString("servis") }
                    assertEquals(ad, beklenen.getString("kullaniciAdi"), entry.username)
                    assertEquals(ad, beklenen.optString("url").ifEmpty { null }, entry.host)
                    assertTrue(ad, entry.hasPassword)
                    val credential = VaultCrypto.credentialById(key, records, entry.id)
                    assertNotNull(ad, credential)
                    assertEquals("$ad ${entry.title}", beklenen.getString("parola"), credential!!.password)
                }
            }
        }
    }

    @Test
    fun `ağ sırlarında eşler tanınmalı`() {
        for (ornek in ornekler) {
            for (cihaz in ornek.cihazlar) {
                val ad = "${ornek.ad} ${cihaz.ad}"
                val sirlar = NetworkSecrets.parse(cihaz.sirlar.getString("test.ag-sirlari"))
                assertNotNull(ad, sirlar)
                assertEquals(ad, cihaz.deviceId, sirlar!!.selfId)
                val esler = ornek.cihazlar.filter { it !== cihaz }
                assertEquals(ad, esler.map { it.deviceId to it.platform }.sortedBy { it.first }, sirlar.peers.map { it.deviceId to it.platform }.sortedBy { it.first })
                sirlar.peers.forEach { assertEquals(ad, 32, it.post.size) }
            }
        }
    }
}
