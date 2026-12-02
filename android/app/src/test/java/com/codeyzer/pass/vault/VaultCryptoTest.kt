package com.codeyzer.pass.vault

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

// Uygulamanın gerçek LocalCipher'ıyla (src/core/crypto/LocalCipher.ts) şifrelenmiş sabit örnek, iPhone'un çözücü testleriyle
// (apple/Tests/CodeyzerKasaTests/VaultCryptoTests.swift) aynı: kimliği zor bir kayıt, silinmiş bir kayıt ve zaman damgası
// sonradan değiştirilmiş (kurcalanmış) bir kayıt.
private const val KEYS = """{"v":1,"localKey":"AwoRGB8mLTQ7QklQV15lbHN6gYiPlp2kq7K5wMfO1dw"}"""
private const val RECORDS = """[{"v":1,"id":"2f6c1a7e-0d3b-4e2a-9c51-7a8b9c0d1e2f","hlc":"0000019a2b3c4d5e:0000:mac","deleted":false,"iv":"BE73QVZyJKH45bOu","ciphertext":"gf59jqY1aKedwuAWZ0SOroBF09rKpC6tLVzdDboMsdbUBGZ58RaUurUD-Hd9Xd7TgwTO1i02A7U54pQvASuVYZMNnEx_m-C_MqT1O6_iBau_psR9HAPbgW_BDhvjwYabwPGt2kQNP2jzPb7jY9OILubakn_cPVqurVko_zZ9jckJWRBDDAml"},{"v":1,"id":"id \"tırnak\" \\ ters / eğik \n satır \t sekme \u0001 kontrol ğüşİ 😀","hlc":"0000019a2b3c4d5f:0001:\"cihaz\"\\x","deleted":false,"iv":"VR23DvZx300R76ZQ","ciphertext":"VPrE8uZJDtoUJzn15eOb6w-CsToefmbloXfIZi6uO4QxRAbr7XAy2EtiUleVheVD8eOAUDLxBYnrQGqEMKtr8zEFa-2yt7U-UDR5umJHC_IH8Fx1AvGf7b-Dc6lwxL4k2Rrjusqhk1GmmWm2nTBCW96e3c-p7KzGzdxnV_JbBoxaOzq4qFt6RggdHSgLuDOiDLis"},{"v":1,"id":"silinen","hlc":"0000019a2b3c4d60:0000:mac","deleted":true,"iv":"uJQdD2u_GQI8zbyz","ciphertext":"8XGn-P8laFxX5xmzBazSmRA3p5s"},{"v":1,"id":"kurcalanan","hlc":"0000019a2b3c4d62:0000:mac","deleted":false,"iv":"nTmmSlKLFyr9FPea","ciphertext":"D0sTR9Dp2vkE6y5dW_29YL2DM-SfmUnGTFt8cKabFqnbDmOBwPBEdPdOz2K777jZg_8IIVGCosxyfojfcAQBbFSpzvnmm7TjSPvzgJNdtPFohgYryJ5MnwDC7xvX3p3k_eJhKh0RxbPOw7vGXoFa03Y"}]"""
// Aynı anahtarla, parolanın bugünkü alan adıyla (parola) yazılmış kayıt; yukarıdakiler eski adla (sifre) yazıldı.
private const val PAROLA_RECORDS = """[{"v":1,"id":"yeni-bicim","hlc":"0000019a2b3c4d63:0000:mac","deleted":false,"iv":"BVwYKIMshn9FPfet","ciphertext":"UWuWws0oMut9AqxeuLG5pRW0lYtmi8glbyo9NCuUXP3kTSfXe27GYuHSCAYWgnLJNnq1_tFzRXObbivXt9i8GjgiPZdsCOKL5vsJ7Zp2qSaBDwgdq6vj9PdIq7tRq8xzGKlxfaZGEFW6jukW3Q3rVC2GyZiOgs4u_-2LriBdnLV6uhug2O_hpO0"}]"""

// Aynı anahtarla, birden çok Android uygulamasına bağlı kayıtlar (inceleme bulgusu O4): ilki android, diğerleri androidApps
// alanında (tekrar ve boş ad atılır); ikincisinde önceki sürüm ilk uygulamayı silmiş, yalnız androidApps kalmış.
private const val APPS_RECORDS = """[{"v":1,"id":"instagram","hlc":"0000019a2b3c4d64:0000:pixel","deleted":false,"iv":"g707B8QyLbbmsEYT","ciphertext":"Ewb1wA70ND3jTzp5tDkh90-V1tcTZDL7bVtAq0z0Z0hAkNBkRlQVPVHmF_gj3ydD4yE2bOCI8FnFLn8EhNS7UQ0_YwjyOX3_JCnDMEbc-UFOY-CO9mj79cMsisamKy96CnQeRNZsRNFYasA8eXLHGElZX8SrIPFAJmwYDiGu-OQiDnVHROL1lprpHqS32hvRuJyZJ0KFXzLlK2cDlgc1tl5-w7VOKRtCPgA2L55e_YSttNMtNK-NnqoEArSkbp38JxlIWTbNWtdXn3HHPQbLPbCP67NMG4VFHx9cFoBnYCehPglGmroDPQoumD84aBSH5O0zPTUMlMRZTZwlWQ"},{"v":1,"id":"yalniz-ikinci","hlc":"0000019a2b3c4d65:0000:pixel","deleted":false,"iv":"PYNdJaavT4Qc8yK-","ciphertext":"7cqB58__T9oUvIc9mm87QVpmnyV07O4cA78U4JKR56uDxgeahRKThTc3qRW0UB8t0-OetqhofiutWrwNs181Vwx3vECFSWyw4N02K7QnWb6Stl11uYfy2Ly3uhCEOfnxjOoElAWcPoyzSYUASj1Ma6xfHsOIcL4-CXlaI3Af9fjXrJLNHza0hY0U"}]"""

// Aynı anahtarla, bağlı uygulamalarının imza özetleri olan kayıt (inceleme bulgusu O11): ilk uygulamanın özeti geçerli,
// ikincininki bozuk, kayda bağlı olmayan bir uygulamanın özeti de var.
private const val CERTS_RECORDS = """[{"v":1,"id":"imzali","hlc":"0000019a2b3c4d65:0000:pixel","deleted":false,"iv":"skMX7gemEZr6PS44","ciphertext":"BpTP94zDa4SxUHcq1h-c8eLDyast_Xim27ARbKVW2qSG9xKXPxEEOpvLv9ci8Uw4Jp896sSBAM7Om4VPvSj1F5udPWgMgZyreqJ9dW3V1xDWG_Y6AiqYJDb186jx6H26ujzwo260Yf7ptgqx432KssBWx0cYQ0yRJZsw508-siqt67rlv0CkH_qL_u-JF5ZBpoaUC2wwPmLJSx_ZhsXQLTAy6AEwtiuand3Z3HZEt0SWyvywwmy-e_PWIBKm-Bnf7S5Ym1RYKwzp-1jsp0J-6_wQmYl2O44czW18_LEZV2Be5mSOQZyGpIiGQqeZrPCi5kW3XidiVnkZqHnFK9KBS6C3HGloDfW2SQ_ItNwsSpAiU2tdbKf5l25j-m432aep3AI_WuNGXHHZ67W7KJbnOYWLhFlmxy4S3SUN5FRcoqXgRQK4NF0T9OKhfbrZsVV5OCD070UrJ7EnJuLnoD1tgBR05IiOgGy3vAYBD7RUV88RUItFrad-9Ob0jsT8Gw_gCOltBsWhV5xXu3uBT8h6zxodKSEXFd3S2umNXGaEjCH733z1HHdi7QJAUJAcG5DR7V4xo_G6fhR67Q9WIixfnoUlLJbIia_k9cgk7lwwbRji1p1CD83cQqzQTzFFUQ"}]"""

class VaultCryptoTest {
    private val key = VaultCrypto.localKey(KEYS)

    @Test
    fun `uygulamanın şifrelediği kayıtlar çözülmeli, silinen ve kurcalanan atlanmalı`() {
        val credentials = VaultCrypto.entries(key, RECORDS)

        assertEquals(listOf("GitHub", "İş Bankası"), credentials.map { it.title })
        assertEquals("deniz@ornek.com", credentials[0].username)
        assertEquals(true, credentials[0].hasPassword)
        assertEquals("gh-1", VaultCrypto.credentialById(key, RECORDS, credentials[0].id)?.password)
        assertEquals("github.com", credentials[0].host)
        assertEquals("id \"tırnak\" \\ ters / eğik \n satır \t sekme \u0001 kontrol ğüşİ 😀", credentials[1].id)
        assertEquals("isbank.com.tr", credentials[1].host)
    }

    @Test
    fun `parola alanı okunmalı, eski adla yazılan kayıtlarda da`() {
        val credentials = VaultCrypto.entries(key, PAROLA_RECORDS)

        assertEquals(listOf("Slack"), credentials.map { it.title })
        assertEquals("deniz", credentials[0].username)
        assertEquals("slack-parolası", VaultCrypto.credentialById(key, PAROLA_RECORDS, "yeni-bicim")?.password)
    }

    @Test
    fun `kayda bağlı bütün Android uygulamaları okunmalı, ilki android alanında`() {
        val credentials = VaultCrypto.entries(key, APPS_RECORDS)

        assertEquals(listOf("com.instagram.android", "com.instagram.barcelona"), credentials[0].apps)
        assertEquals("Instagram", credentials[0].title)
        assertEquals(listOf("com.ornek.banka.kurumsal"), credentials[1].apps)
        // Adı ve adresi olmayan kaydın adı ilk uygulamasıdır (uygulamadaki recordTitle)
        assertEquals("com.ornek.banka.kurumsal", credentials[1].title)
        assertEquals(emptyList<String>(), VaultCrypto.entries(key, PAROLA_RECORDS).single().apps)
    }

    @Test
    fun `yanlış anahtar hiçbir kaydı açmamalı`() {
        val other = VaultCrypto.localKey("""{"v":1,"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}""")
        assertEquals(0, VaultCrypto.entries(other, RECORDS).size)
    }

    @Test
    fun `kayıt dosyası yoksa liste boş olmalı, bozuk anahtar ve bozuk dosya reddedilmeli`() {
        assertEquals(0, VaultCrypto.entries(key, null).size)
        assertThrows(VaultCrypto.UnreadableException::class.java) { VaultCrypto.localKey("{}") }
        assertThrows(VaultCrypto.UnreadableException::class.java) { VaultCrypto.entries(key, "[{") }
    }

    @Test
    fun `ek doğrulama verisi JSON stringify ile birebir aynı olmalı`() {
        val aad = String(VaultCrypto.aad("a\"b\\c/d\ne\u0001ğ😀", "h", false), Charsets.UTF_8)
        assertEquals("[\"codeyzer-local-v1\",\"a\\\"b\\\\c/d\\ne\\u0001ğ😀\",\"h\",false]", aad)
        // Eşleşmeyen vekil karakter JS'teki gibi kaçırılır (JSON.stringify, ES2019)
        assertEquals("\"\\ud800x\"", VaultCrypto.jsonString("\ud800x"))
    }

    @Test
    fun `adres`() {
        assertEquals("github.com", VaultCrypto.hostOf("https://www.github.com/login"))
        assertEquals("mail.google.com", VaultCrypto.hostOf("mail.google.com"))
        assertEquals("example.com", VaultCrypto.hostOf("https://deniz:gizli@Example.com:8443/a?b#c"))
        assertNull(VaultCrypto.hostOf("  "))
    }

    @Test
    fun `bağlı uygulamaların imza özetleri okunmalı, bağlı olmayanınki ve bozuk özet atılmalı (inceleme bulgusu O11)`() {
        val credential = VaultCrypto.entries(key, CERTS_RECORDS).single()
        assertEquals(listOf("com.instagram.android", "com.instagram.barcelona"), credential.apps)
        assertEquals(mapOf("com.instagram.android" to setOf(List(32) { "AB" }.joinToString(":"))), credential.appCerts)
        // Özetsiz kayıtta boş
        assertEquals(emptyMap<String, Set<String>>(), VaultCrypto.entries(key, APPS_RECORDS)[0].appCerts)
    }

    @Test
    fun `öneriden seçilen hesapta yalnız o kayıt çözülmeli (inceleme bulgusu O12)`() {
        val all = VaultCrypto.entries(key, RECORDS)
        val chosen = VaultCrypto.credentialById(key, RECORDS, all[1].id)
        assertEquals(all[1], chosen?.entry)
        // Silinmiş ve kurcalanmış (zaman damgası değiştirilmiş) kayıt ile olmayan kimlik: null, liste açılır
        val stored = org.json.JSONArray(RECORDS)
        val unreadable = (0 until stored.length()).map { stored.getJSONObject(it).getString("id") }.filter { id -> all.none { it.id == id } }
        assertEquals(2, unreadable.size)
        for (id in unreadable) assertNull(VaultCrypto.credentialById(key, RECORDS, id))
        assertNull(VaultCrypto.credentialById(key, RECORDS, "olmayan"))
        assertNull(VaultCrypto.credentialById(key, null, all[0].id))
        // Yanlış anahtar hiçbirini açmaz
        val other = VaultCrypto.localKey("""{"v":1,"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}""")
        assertNull(VaultCrypto.credentialById(other, RECORDS, all[0].id))
    }
}
