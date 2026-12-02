package com.codeyzer.pass.vault

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Kasa sırrının doğrulamaya bağlı anahtarla yeniden mühürlenmesi (inceleme bulgusu G4). Keystore ve dosya burada
 * bellekte; mühürlemenin her yazması ayrı ayrı yarıda kesilir ve dosyadaki sırrın her durumda var olan bir anahtarla
 * açıldığı, sonraki açılışın işi bitirdiği denetlenir.
 */
class VaultKeysTest {
    /** Yazmanın yarıda kalışı: işlem hata verir ve süreç sürer, ya da süreç işlemden önce veya sonra ölür. */
    private enum class Kesinti { HATA, ONCESINDE_OLUM, SONRASINDA_OLUM }

    private class Hata : Exception()

    /** Keystore'daki anahtar çifti: kimliği (her üretimde yeni) ve doğrulamaya bağlı mı. */
    private data class Anahtar(val id: Int, val secure: Boolean)

    /** Bellekteki Keystore ve sır dosyası. */
    private class Bellek : VaultKeys.Steps {
        val keys = linkedMapOf<String, Anahtar>()
        var file: JSONObject? = null
        /** n. yazma (anahtar üretme, dosya yazma ya da anahtar silme) yarıda kalır. */
        var kesinti: Pair<Int, Kesinti>? = null
        var yazma = 0
            private set
        private var oldu = false
        private var uretilen = 0

        /** Süreç yeniden başlar: anahtarlar ve dosya durur, kesinti kalkar. */
        fun yenidenBasla() {
            oldu = false
            kesinti = null
            yazma = 0
        }

        private fun yasiyor() {
            if (oldu) throw Hata()
        }

        private fun yaz(etki: () -> Unit) {
            yasiyor()
            yazma += 1
            val (sira, tur) = kesinti ?: return etki()
            if (sira != yazma) return etki()
            when (tur) {
                Kesinti.HATA -> throw Hata()
                Kesinti.ONCESINDE_OLUM -> {
                    oldu = true
                    throw Hata()
                }
                Kesinti.SONRASINDA_OLUM -> {
                    etki()
                    oldu = true
                    throw Hata()
                }
            }
        }

        override fun read(): JSONObject? {
            yasiyor()
            return file?.let { JSONObject(it.toString()) }
        }

        override fun hasKey(alias: String): Boolean {
            yasiyor()
            return alias in keys
        }

        override fun generate(alias: String, secure: Boolean) = yaz { keys[alias] = Anahtar(++uretilen, secure) }

        override fun seal(alias: String, value: String): JSONObject {
            yasiyor()
            // Sarılmış AES anahtarının yerine anahtar çiftinin kimliği: başka anahtar onu açamaz
            val key = keys.getValue(alias)
            return JSONObject().put("v", 1).put("a", alias).put("k", "${key.id}").put("iv", "iv").put("c", value)
        }

        override fun write(sealed: JSONObject) = yaz { file = JSONObject(sealed.toString()) }

        override fun deleteKey(alias: String) = yaz { keys.remove(alias) }

        /** Dosyadaki sırrı açar (kilit açma gibi); açılamazsa sır kaybolmuştur. */
        fun ac(): Pair<String, Anahtar> {
            val sealed = file ?: throw AssertionError("sır dosyası yok")
            val key = keys[VaultKeys.aliasOf(sealed)] ?: throw AssertionError("dosyanın anahtarı yok: sır kayboldu")
            if ("${key.id}" != sealed.getString("k")) throw AssertionError("anahtar yeniden üretilmiş: sır açılmaz")
            return sealed.getString("c") to key
        }
    }

    /** Kilit ekranı yokken önceki sürümle kurulmuş kasa: anahtar doğrulamasız, dosyada anahtarın adı yok. */
    private fun eskiKasa() = Bellek().apply {
        keys[VaultKeys.FIRST] = Anahtar(100, secure = false)
        file = JSONObject().put("v", 1).put("k", "100").put("iv", "iv").put("c", "anahtarlar")
    }

    /** Uygulamanın kilit açması: sır açılır, sonra gerekiyorsa doğrulamaya bağlanır (hatası kilidi açmayı bozmaz). */
    private fun kilitAc(bellek: Bellek, deviceSecure: Boolean = true): String {
        val opened = bellek.read() ?: throw AssertionError("sır dosyası yok")
        val (value, key) = bellek.ac()
        runCatching { VaultKeys.afterUnlock(bellek, opened, value, deviceSecure, key.secure) }
        return value
    }

    /** Sır doğrulamaya bağlı anahtarla açılıyor; Keystore'da başka anahtar kalmadı. */
    private fun assertKorumali(bellek: Bellek, durum: String) {
        val (value, key) = bellek.ac()
        assertEquals(durum, "anahtarlar", value)
        assertTrue(durum, key.secure)
        assertEquals(durum, listOf(VaultKeys.aliasOf(bellek.file!!)), bellek.keys.keys.toList())
    }

    @Test
    fun `kilit ekranı sonradan kurulunca ilk kilit açılışında sır doğrulamaya bağlı yeni anahtarla mühürlenmeli`() {
        val bellek = eskiKasa()

        assertEquals("anahtarlar", kilitAc(bellek))

        assertEquals(VaultKeys.SECOND, bellek.file!!.getString("a"))
        assertKorumali(bellek, "ilk açılış")
    }

    @Test
    fun `kilit ekranı yokken ve anahtar zaten doğrulamaya bağlıyken yeniden mühürlenmemeli`() {
        assertTrue(VaultKeys.needsProtection(deviceSecure = true, keyRequiresAuthentication = false))
        assertFalse(VaultKeys.needsProtection(deviceSecure = false, keyRequiresAuthentication = false))
        assertFalse(VaultKeys.needsProtection(deviceSecure = true, keyRequiresAuthentication = true))
        assertFalse(VaultKeys.needsProtection(deviceSecure = false, keyRequiresAuthentication = true))

        val kilitsiz = eskiKasa()
        assertEquals("anahtarlar", kilitAc(kilitsiz, deviceSecure = false))
        assertEquals(0, kilitsiz.yazma)
        assertFalse(kilitsiz.ac().second.secure)

        val korunan = Bellek()
        VaultKeys.seal(korunan, "anahtarlar", secure = true)
        korunan.yenidenBasla()
        assertEquals("anahtarlar", kilitAc(korunan))
        assertEquals(0, korunan.yazma)
    }

    @Test
    fun `yeniden mühürleme hangi yazmada yarıda kalırsa kalsın sır açılmalı, sonraki açılış işi bitirmeli`() {
        for (tur in Kesinti.values()) {
            for (sira in 1..4) {
                val durum = "$tur, $sira. yazma"
                val bellek = eskiKasa()
                bellek.kesinti = sira to tur
                assertEquals("$durum: bu açılış", "anahtarlar", kilitAc(bellek))

                bellek.yenidenBasla()
                assertEquals("$durum: sonraki açılış", "anahtarlar", kilitAc(bellek))
                assertKorumali(bellek, durum)
            }
        }
    }

    @Test
    fun `sonraki açılış da yarıda kalsa sır açılmalı, bir sonraki işi bitirmeli`() {
        for (tur in Kesinti.values()) {
            for (ilk in 1..3) {
                for (ikinci in 1..3) {
                    val durum = "$tur, önce $ilk. sonra $ikinci. yazma"
                    val bellek = eskiKasa()
                    bellek.kesinti = ilk to tur
                    assertEquals(durum, "anahtarlar", kilitAc(bellek))

                    bellek.yenidenBasla()
                    bellek.kesinti = ikinci to tur
                    assertEquals(durum, "anahtarlar", kilitAc(bellek))

                    bellek.yenidenBasla()
                    assertEquals(durum, "anahtarlar", kilitAc(bellek))
                    assertKorumali(bellek, durum)
                }
            }
        }
    }

    @Test
    fun `açıldıktan sonra sır silindiyse ya da yeniden yazıldıysa dokunulmamalı`() {
        val silinen = eskiKasa()
        val acilan = silinen.read()!!
        silinen.file = null
        VaultKeys.afterUnlock(silinen, acilan, "anahtarlar", deviceSecure = true, keyRequiresAuthentication = false)
        assertEquals(null, silinen.file)
        assertEquals(0, silinen.yazma)

        val yenilenen = eskiKasa()
        val eski = yenilenen.read()!!
        VaultKeys.seal(yenilenen, "yeni kasa", secure = false)
        val yeni = yenilenen.file.toString()
        VaultKeys.afterUnlock(yenilenen, eski, "anahtarlar", deviceSecure = true, keyRequiresAuthentication = false)
        assertEquals(yeni, yenilenen.file.toString())
        assertEquals("yeni kasa", yenilenen.ac().first)
    }

    @Test
    fun `önceki sürümün dosyası ilk anahtarla açılmalı, yeni mühür anahtarın adını taşımalı`() {
        assertEquals(VaultKeys.FIRST, VaultKeys.aliasOf(JSONObject().put("v", 1).put("k", "x")))
        assertEquals(VaultKeys.SECOND, VaultKeys.aliasOf(JSONObject().put("a", VaultKeys.SECOND)))
        assertEquals(VaultKeys.FIRST, VaultKeys.aliasOf(JSONObject().put("a", "başka")))

        val bellek = Bellek()
        VaultKeys.seal(bellek, "anahtarlar", secure = true)
        assertEquals(VaultKeys.FIRST, bellek.file!!.getString("a"))
        assertEquals(1, bellek.file!!.getInt("v"))
    }

    @Test
    fun `her mühürde anahtar öbür adda yeni üretilmeli, eskisi dosya yazıldıktan sonra silinmeli`() {
        val bellek = Bellek()
        VaultKeys.seal(bellek, "bir", secure = true)
        val ilk = bellek.ac().second

        VaultKeys.seal(bellek, "iki", secure = true)

        assertEquals(VaultKeys.SECOND, bellek.file!!.getString("a"))
        assertEquals("iki", bellek.ac().first)
        assertTrue(bellek.ac().second != ilk)
        assertEquals(listOf(VaultKeys.SECOND), bellek.keys.keys.toList())
    }
}
