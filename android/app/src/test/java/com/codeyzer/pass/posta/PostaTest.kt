package com.codeyzer.pass.posta

import com.codeyzer.pass.TestData
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

// Uygulamanın gerçek çekirdeğiyle (src/core) üretilmiş sabit örnek, Swift'in PostaTests'iyle aynı: iPhone'un ağ sırları,
// Mac'in o dönemdeki keşif ilanı ve Mac'in iPhone'un "getir" isteğine verdiği posta cevabı. Anahtarlar yalnızca bu test
// içindir.
private const val SECRETS = """{"v":1,"self":"meEZD-pUFQqeobrfYIl3VA","peers":[{"info":{"deviceId":"hts0U771uyO07n30fh11dA","name":"MacBook","platform":"macos","ecdhPublicKey":"BJFMG0YkjrjGFS6VLWsrs9PcsYr_nVH8Rf5honyeKf-WfKasZkhZBE1s_7FHZIJzsKMAmmoiKKUGiFNJmQRXm5o","signingPublicKey":"BGrtjVewJWhjjvGaxeH8Ig5JDwHN-1FOMvoxI-Q5F4DMSCV8064UJsePcDgTkO5Uq1KH1kl6eocvTT8lNOnYZ4k"},"discovery":"nzRXK9fDaesE1V_9zKC09cOll-_Qlm5bizPEeVKcR7g","post":"lMM8wdm3E7DDf2ftsw8cC1xb_Bzpr8iKet-73AMinz8"}]}"""
private const val MAC_TAGS = "IcMWTjsRbKkzxtQnxoVnm8fz9V_gj0NmsIAFu3LuJFTM"
private const val EPOCH = 2850000L
private const val REQUEST_ID = "AAECAwQFBgcICQoLDA0ODw"
private const val REPLY_FRAME = """{"v": 1, "posta": "dT1Urx5LpTGMKnbNVJ3hKlzQ1V0bowBb-55Byu8b8rJIbVFeSxmL9K6GP7OdFtqpDZz1P77jbYfTccmMTJ1VQ0HhMvf1VBUpHEL0WlJeBJlRgCFgGSonlVQcAofiyH9SNbNUgko7VDC1nNAS1khxlv7YtOlykac2kTovcgKMgA4p9hgkoobv8skVTbBaAsx7BX2t9FAM44RIUKH2B6vngcHCDcT2x4-gU4GPC2BWy-AyYqkb8DvgEbf3bt3PIHJL5LW_7pUehUtMjjvDyRBiSlbHq19YbuwgguUlJyitE7CP47nia1us1cCeLihgjbu9vvxaynchCDt7x4GSdCX8k4sSt59syVF4Zvv1Kc7ekwfF3n7tccmHZpy4OSTpAb_crQu6ewdSI3Ix2Ne1TBPl53UHWecXwABw5T72xYxOOunhe0MBbZv13C3_cb62f0R8npKRBuH2_gWc4W3HKkfZG_MiQ9VrG5HH7os6ciw9YALO_ceGi-1Ez-Ipcy2wWkDXbM2kD6eLuxRbKVGDNfobIa8N-NbFZMXbIE1xJJ7G0FA2U7wogP-JJbk5FFAbwMvJOeMwqjszu-tOAk2SvOAZTUpeRgWQBYk74eOfR5tGoN4b6s2iYgvHx29fOayCQZuuWQoVlTFWBfrX-8hQUxbUFfYX4LrYhwiGb323yAMR2ss637wjuXtAY02vd8XNx99sIYmQ8W_-5KpF0efhu8rDt7f71mpfDK03FDQU0YcUYDuJTajyYDbS6DptOgvUclIV4fS2kUk33TXDQ0btJBB42cDYP7hakUzWj-nVeaXcwJzQbsVQLvqwcXsSnMJpE0s6eBuKtDTlDCdZxbPJ70k3JT2Sa5CFwkit2axWL75a7uR7Zd_J1g8PXF2TdeBSIBOGekzJXNicvzvjzvsZoKMlUMONL8gkR8d3HnFDCALLORQq-XrDHaRql4UD6N5YZyzYyBE21x98fjraJsIaq97Mk4GUvvYzWxUZCxSoUajNjcqO-pp5Tuq3h3AUEQXjG0l6kvGSL2yTOlY2YdHCd4RhMukQT9iwq_ZQx3ulEPACIBQcGHY-OB623V5W0cKeliRKmBr0p1JQyUmXiA3GtKrcn1Hpnguo9P4ty7v3vUMJC0d_i_haLpgYtiqjmq4DN7KIP5HOglxUC51aSxe3WD76ZF3jRIecSM3bY41iDV07PiFBItNFOq8PJmZWF58-UyLfK6nM2GzPkxtlBqEgBYpdeL47joLD1LqeYy0WwCTxEQFT_PVc6P1vi_1kvbCC1357F7lVNSh4Ghml_aV51SXV5XvOVkBkAE3vzWJz1_yEzcw-lFEF9WSY-4CS8rypmfxhZVz783_ogN46M8krk-uHZSpn5Ev4x6SsqhueD0CxoHflSedX4urG9ouln8wrFtN_deWoSvQ4mIhLyqkN8hrGJgVe7uSwAnYw1xVNF88__u9gTbYRRAxxygSRQ_7Qr-qDVXBBJ1k-c2BFz6DsbqGmZK_vyfi0HIsgSocW7n81KDZcF3mwVJCe8bH-TcZxaC2fJU5dY7M8Yf_7qBy3H4ff8MoAfWJw9U5YTsUeyIb9mP_DbnJzHV5-lfTY_S7lSaWHmz9xG5KHBV1b3gDU5dRY0GrU8JGpyR0467FfusjQ-tn5C9Na9g9Lo0LGW-FFtKAOCHFqIeLVKdJrzHf0awdQf62_mhpNvUCiZrGyLetk35tUfKvt7_XcZBLozwhkJRRPCz9w4HxClT7LBvQgm3Vs_YT984als95wBBk4BO6AifFjnrcimR3Yf_ylqPfN4B5jS48QIPdx364fnrDooF6bhvpTtqxM9zpyZM-bGPKJSla9fpjtGE3LMoJlF99iSiOAF1PDKsF4QROQUSpLbFxAYgFlNcjtPYhWr4vV3Zig8WHGuFNc9vM2ptfCk91-svplrwd74Oth2vOYJsNDh5inc35jOcZbYKZb7b_zZsbC-tLpm_CCCauxls_6yDNscVDSMiGV2GiUVIsGX-iF8EffZWXeOwt0Gdv6qpZGZKCSK_ZEo5n0KUhQJ3op0aNWFXGwSd_8gdEAsvgEnqvgwRUXb9Kdl2DAY8X5mQ59U2B2ceMM2OdQWvyGgvNsXw"}"""

class PostaTest {
    private val secrets = NetworkSecrets.parse(SECRETS)!!
    private val mac = secrets.peers[0]

    @Test
    fun `ağ sırları okunmalı`() {
        assertEquals("meEZD-pUFQqeobrfYIl3VA", secrets.selfId)
        assertEquals(listOf("hts0U771uyO07n30fh11dA"), secrets.peers.map { it.deviceId })
        assertEquals(32, mac.post.size)
        assertNull(NetworkSecrets.parse("{}"))
    }

    @Test
    fun `eşin platformu okunmalı, masaüstü arka planda da ilan verir, telefon ve tablet vermez (inceleme bulgusu E8)`() {
        assertEquals("macos", mac.platform)
        assertTrue(mac.advertisesInBackground)
        val platforms = listOf("ios", "android", "windows", "linux", "")
        assertEquals(listOf(false, false, true, true, true), platforms.map { PeerSecret("x", ByteArray(32), ByteArray(32), it).advertisesInBackground })
    }

    @Test
    fun `Mac'in ilanı keşif etiketinden tanınmalı, uzak dönemde tanınmamalı`() {
        val now = EPOCH * 600_000 + 1_000
        val txt = mapOf("v" to "1", "t0" to MAC_TAGS)
        assertEquals(mac.deviceId, Discovery.identify(txt, secrets.peers, now)?.deviceId)
        // Komşu dönem kabul edilir, daha uzağı edilmez
        assertNotNull(Discovery.identify(txt, secrets.peers, now + 600_000))
        assertNull(Discovery.identify(txt, secrets.peers, now + 1_800_000))
        assertNull(Discovery.identify(mapOf("v" to "1", "t0" to "AAAAAAAAAAA"), secrets.peers, now))
        assertNull(Discovery.identify(mapOf("v" to "2", "t0" to MAC_TAGS), secrets.peers, now))
    }

    @Test
    fun `posta cevabı sadece kendi isteğine açılmalı`() {
        val reply = PostFrame.openReply(mac.post, REQUEST_ID, JSONObject(REPLY_FRAME))
        assertEquals("getir", reply.getString("type"))
        assertEquals(false, reply.getBoolean("unlocked"))
        assertEquals(1, reply.getJSONArray("letters").length())
        assertThrows(Exception::class.java) { PostFrame.openReply(mac.post, "BBECAwQFBgcICQoLDA0ODw", JSONObject(REPLY_FRAME)) }
        assertThrows(Exception::class.java) { PostFrame.openReply(ByteArray(32) { 1 }, REQUEST_ID, JSONObject(REPLY_FRAME)) }
    }

    @Test
    fun `istek posta anahtarıyla istek bağlamında mühürlenmeli`() {
        val request = JSONObject().put("type", "getir").put("records", JSONArray()).put("ops", JSONArray()).put("have", JSONArray())
        val sealed = PostFrame.sealRequest(mac.post, secrets.selfId, request)
        val frame = JSONObject(sealed.body)
        assertEquals(1, frame.getInt("v"))
        assertEquals(22, sealed.id.length)
        // Cevap bağlamıyla açılamaz: istek ve cevap birbirine karışmaz
        assertThrows(Exception::class.java) { PostFrame.openReply(mac.post, sealed.id, frame) }
    }

    @Test
    fun `ayrılıyorum isteği uygulamanınkiyle birebir aynı (test-verileri posta ayriliyorum)`() {
        // Arka plan işi eşlerle konuşmayı bitirince gönderir: eşin kartındaki "Bağlı" hemen kalkar (POSTA_VE_BULUT.md 3.8 › Kart)
        val expected = TestData.json("posta/ayriliyorum.json").getJSONObject("istek")
        assertEquals(TestData.plain(expected), TestData.plain(PostRequests.away()))
        // Her çağrı yeni nesne: mühürleme kimliği ve göndereni ekler, sonraki isteğe taşınmaz
        PostFrame.sealRequest(mac.post, secrets.selfId, PostRequests.away())
        assertEquals(TestData.plain(expected), TestData.plain(PostRequests.away()))
    }

    @Test
    fun `arka plan işi ayrılıyorumu yalnız eş cevap verdiyse ve uygulama önde değilse gönderir`() {
        val cases = TestData.json("posta/ayriliyorum.json").getJSONObject("arkaPlanIsi").getJSONArray("durumlar")
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            val farewell = PostRequests.farewell(case.getBoolean("cevapVerdi"), case.getBoolean("onde"))
            assertEquals(case.toString(), case.getBoolean("gonderilir"), farewell != null)
            farewell?.let { assertEquals(TestData.plain(PostRequests.away()), TestData.plain(it)) }
        }
    }
}
