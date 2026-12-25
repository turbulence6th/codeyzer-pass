package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.VaultEntry
import com.codeyzer.pass.vault.VaultCrypto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun hesap(id: String, title: String, url: String? = null, android: String? = null, username: String = "deniz", apps: List<String> = listOfNotNull(android)) =
    VaultCrypto.entry(id, username, true, title, url, apps)

/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt). */
private fun imza(bayt: String) = List(32) { bayt }.joinToString(":")

class AccountsTest {
    private val all = listOf(
        hesap("gh", "GitHub", url = "https://github.com/login"),
        hesap("gist", "Gist", url = "gist.github.com"),
        hesap("blog", "Blog", url = "https://deniz.github.io"),
        hesap("is", "İş Bankası", url = "https://www.isbank.com.tr", android = "com.pozitron.iscep"),
        hesap("slack", "Slack", url = "slack.com"),
    )
    private val site = SitesTest.list::site

    private fun ids(list: List<VaultEntry>) = list.map { it.id }

    @Test
    fun `tarayıcıda kayıt edilebilir alan adına uyan hesaplar üstte olmalı`() {
        val list = Accounts.list(all, "com.android.chrome", "gist.github.com", trustedDomain = true, emptyMap(), emptySet(), site)
        assertEquals(listOf("gist", "gh"), ids(list.matched))
        assertEquals(emptyList<String>(), ids(list.suggested))
        assertEquals(listOf("blog", "is", "slack"), ids(list.others))
    }

    @Test
    fun `bağlı sitenin hesabı ayrı listede, sormadan doldurulmaz ama seçilince onaysız dolar - CHROME_EKLENTISI 6_15`() {
        val steam = hesap("steam", "Steam", url = "https://store.steampowered.com")
        val eski = hesap("eski", "Discord eski", url = "discordapp.com")
        val kasa = all + steam + eski
        val bagli = LinkedSitesTest.list::linked
        val list = Accounts.list(kasa, "com.android.chrome", "steamcommunity.com", trustedDomain = true, emptyMap(), emptySet(), site, bagli)
        assertEquals(emptyList<String>(), ids(list.matched))
        assertEquals(listOf("steam"), ids(list.linked))
        assertFalse("steam" in ids(list.others))
        // Tek uyan bağlı hesap sormadan doldurulmaz: liste açılır, hesabın kendi sitesi orada yazar
        assertNull(Accounts.autoFill(list, pick = false, unsecuredPage = false))
        assertNull(Accounts.fillCheck(steam, list, trustedDomain = true, page = "steamcommunity.com", linked = false, linkable = false))
        // Öneriden seçilen bağlı hesap uyar (öneride kaydın sitesi yazıyordu)
        assertTrue(Accounts.fits(steam, "com.android.chrome", "steamcommunity.com", trustedDomain = true, emptyMap(), emptySet(), site, bagli))
        // Tek yönlü bağın tersi ve doğrulanmamış uygulamanın bildirdiği sayfa bağlı sayılmaz
        assertEquals(emptyList<String>(), ids(Accounts.list(kasa, "com.android.chrome", "discordapp.com", trustedDomain = true, emptyMap(), emptySet(), site, bagli).linked))
        assertEquals(listOf("eski"), ids(Accounts.list(kasa, "com.android.chrome", "discord.com", trustedDomain = true, emptyMap(), emptySet(), site, bagli).linked))
        assertEquals(emptyList<String>(), ids(Accounts.list(kasa, "com.ornek.uygulama", "steamcommunity.com", trustedDomain = false, emptyMap(), emptySet(), site, bagli).linked))
        assertFalse(Accounts.fits(steam, "com.ornek.uygulama", "steamcommunity.com", trustedDomain = false, emptyMap(), emptySet(), site, bagli))
    }

    @Test
    fun `Apple yalnız alt alanı yazdıysa bağ sitenin geri kalanına genişlemez - CHROME_EKLENTISI 6_15`() {
        val heroku = hesap("heroku", "Heroku", url = "https://dashboard.heroku.com/")
        val kasa = all + heroku
        val linked = LinkedSitesTest.list::linked
        val bagli = { page: String -> ids(Accounts.list(kasa, "com.android.chrome", page, trustedDomain = true, emptyMap(), emptySet(), site, linked).linked) }
        assertEquals(listOf("heroku"), bagli("verify.salesforce.com"))
        assertEquals(emptyList<String>(), bagli("evilcorp.my.salesforce.com"))
        assertEquals(emptyList<String>(), bagli("salesforce.com"))
        assertTrue(Accounts.fits(heroku, "com.android.chrome", "verify.salesforce.com", trustedDomain = true, emptyMap(), emptySet(), site, linked))
        assertFalse(Accounts.fits(heroku, "com.android.chrome", "evilcorp.my.salesforce.com", trustedDomain = true, emptyMap(), emptySet(), site, linked))
    }

    @Test
    fun `ortak alanda başka bir alt alanın hesabı önerilmemeli`() {
        val kotu = Accounts.list(all, "com.android.chrome", "kotu.github.io", trustedDomain = true, emptyMap(), emptySet(), site)
        assertEquals(emptyList<String>(), ids(kotu.matched))
        val blog = Accounts.list(all, "com.android.chrome", "www.deniz.github.io", trustedDomain = true, emptyMap(), emptySet(), site)
        assertEquals(listOf("blog"), ids(blog.matched))
    }

    @Test
    fun `uygulamada paket adına ya da bekleyen bağlantıya uyan hesaplar üstte olmalı`() {
        assertEquals(listOf("is"), ids(Accounts.list(all, "com.pozitron.iscep", null, trustedDomain = false, emptyMap(), emptySet(), site).matched))
        val linked = Accounts.list(all, "com.Slack", null, trustedDomain = false, mapOf("slack" to listOf(AppLink("com.Slack"))), emptySet(), site)
        assertEquals(listOf("slack"), ids(linked.matched))
        assertEquals(emptyList<String>(), ids(Accounts.list(all, "com.ornek", null, trustedDomain = false, emptyMap(), emptySet(), site).matched))
    }

    @Test
    fun `uygulamanın kendi web görünümündeki sayfaya uyanlar sadece öneri olmalı`() {
        // Uygulama github.com sayfası gösterdiğini söylüyor ama tarayıcı değil: kendiliğinden doldurulmaz (AutoSpill)
        val list = Accounts.list(all, "com.ornek.webview", "github.com", trustedDomain = false, emptyMap(), emptySet(), site)
        assertEquals(emptyList<String>(), ids(list.matched))
        assertEquals(listOf("gist", "gh"), ids(list.suggested))
        assertEquals(listOf("blog", "is", "slack"), ids(list.others))
        // Kullanıcı bağladıysa uygulamanın hesabıdır
        val linked = Accounts.list(all, "com.ornek.webview", "github.com", trustedDomain = false, mapOf("gh" to listOf(AppLink("com.ornek.webview"))), emptySet(), site)
        assertEquals(listOf("gh"), ids(linked.matched))
        assertEquals(listOf("gist"), ids(linked.suggested))
    }

    @Test
    fun `uygulamaya bağlı hesap uygulamanın web görünümündeki başka sitede eşleşmemeli`() {
        // Facebook'a bağlı hesap, uygulama içi tarayıcıda oltalama sayfası (O1): sormadan doldurulmamalı
        val hesaplar = listOf(
            hesap("fb", "Facebook", url = "https://www.facebook.com", android = "com.facebook.katana"),
            hesap("fbapp", "Facebook uygulaması", android = "com.facebook.katana"),
        )
        val oltalama = Accounts.list(hesaplar, "com.facebook.katana", "facebook-guvenlik.com", trustedDomain = false, emptyMap(), emptySet(), site)
        // Adresi olmayan kaydın karşılaştırılacak sitesi yok: uygulamanındır
        assertEquals(listOf("fbapp"), ids(oltalama.matched))
        assertEquals(listOf("fb"), ids(oltalama.others))
        // Bekleyen bağlantı da aynı kurala uyar
        val bagli = Accounts.list(all, "com.ornek.webview", "kotu.com", trustedDomain = false, mapOf("gh" to listOf(AppLink("com.ornek.webview"))), emptySet(), site)
        assertEquals(emptyList<String>(), ids(bagli.matched))
        // Uygulamanın kendi sitesindeki giriş sayfası (LinkedIn'in web görünümü gibi) eşleşmeye devam eder
        val kendi = Accounts.list(hesaplar, "com.facebook.katana", "m.facebook.com", trustedDomain = false, emptyMap(), emptySet(), site)
        assertEquals(listOf("fb", "fbapp"), ids(kendi.matched))
    }

    @Test
    fun `birden çok uygulamaya bağlı hesap her birinde eşleşmeli, bekleyen bağlantılar da (inceleme bulgusu O4)`() {
        val hesaplar = listOf(
            hesap("insta", "Instagram", url = "https://www.instagram.com", apps = listOf("com.instagram.android", "com.instagram.barcelona")),
            hesap("banka", "Banka", android = "com.ornek.banka"),
        )
        for (app in listOf("com.instagram.android", "com.instagram.barcelona")) {
            assertEquals(listOf("insta"), ids(Accounts.list(hesaplar, app, null, trustedDomain = false, emptyMap(), emptySet(), site).matched))
        }
        // Kayıtta bir uygulama, servisin bekleyen bağlantısında ikinci uygulama: ikisinde de eşleşir
        val bekleyen = mapOf("banka" to listOf(AppLink("com.ornek.banka.kurumsal"), AppLink("com.ornek.banka.is")))
        for (app in listOf("com.ornek.banka", "com.ornek.banka.kurumsal", "com.ornek.banka.is")) {
            assertEquals(listOf("banka"), ids(Accounts.list(hesaplar, app, null, trustedDomain = false, bekleyen, emptySet(), site).matched))
        }
        assertEquals(emptyList<String>(), ids(Accounts.list(hesaplar, "com.baska", null, trustedDomain = false, bekleyen, emptySet(), site).matched))
    }

    @Test
    fun `şifrelenmemiş sayfada http ile kaydedilmemiş hesap sormadan doldurulmamalı, onay istemeli`() {
        val gh = hesap("gh", "GitHub", url = "https://github.com/login")
        val eski = hesap("eski", "Eski site", url = " HTTP://eskisite.com")
        assertTrue(eski.http)
        assertFalse(gh.http)
        assertFalse(hesap("x", "X", url = "x.com").http)
        assertTrue(Accounts.needsConfirm(gh, unsecuredPage = true))
        assertFalse(Accounts.needsConfirm(eski, unsecuredPage = true))
        assertFalse(Accounts.needsConfirm(gh, unsecuredPage = false))
        // Uyan tek hesap https'te kaydedildiyse şifrelenmemiş sayfada liste açılır
        val tek = Accounts.list(listOf(gh), "com.android.chrome", "github.com", trustedDomain = true, emptyMap(), emptySet(), site)
        assertNull(Accounts.autoFill(tek, pick = false, unsecuredPage = true))
        assertEquals("gh", Accounts.autoFill(tek, pick = false, unsecuredPage = false)?.id)
        assertNull(Accounts.autoFill(tek, pick = true, unsecuredPage = false))
        val eskiTek = Accounts.list(listOf(eski), "com.android.chrome", "eskisite.com", trustedDomain = true, emptyMap(), emptySet(), site)
        assertEquals("eski", Accounts.autoFill(eskiTek, pick = false, unsecuredPage = true)?.id)
    }

    @Test
    fun `arama başlıkta, alan adında ve kullanıcı adında Türkçe harflerden bağımsız olmalı`() {
        assertEquals(listOf("is"), ids(Accounts.search(all, "IS BANK")))
        assertEquals(listOf("is"), ids(Accounts.search(all, "iş ban")))
        assertEquals(listOf("gist"), ids(Accounts.search(all, "gist.git")))
        assertEquals(5, Accounts.search(all, "  ").size)
    }

    @Test
    fun `uygulamaya bağlı hesap aynı adlı ama başka imzalı uygulamada eşleşmemeli (inceleme bulgusu O11)`() {
        val gercek = imza("AB")
        val sahte = imza("EE")
        val insta = VaultCrypto.entry("insta", "deniz", true, "Instagram", "https://instagram.com", listOf("com.instagram.android"), mapOf("com.instagram.android" to listOf(gercek)))
        val eski = hesap("eski", "Eski", android = "com.ornek.eski")
        val hesaplar = listOf(insta, eski)
        assertEquals(listOf("insta"), ids(Accounts.list(hesaplar, "com.instagram.android", null, trustedDomain = false, emptyMap(), setOf(gercek), site).matched))
        // Aynı paket adıyla dışarıdan yüklenmiş uygulama: hesap listede kalır ama eşleşmez, sormadan doldurulmaz
        val sahteListe = Accounts.list(hesaplar, "com.instagram.android", null, trustedDomain = false, emptyMap(), setOf(sahte), site)
        assertEquals(emptyList<String>(), ids(sahteListe.matched))
        assertEquals(listOf("eski", "insta"), ids(sahteListe.others))
        assertNull(Accounts.autoFill(sahteListe, pick = false, unsecuredPage = false))
        // Özetsiz bağlantı (elle yazılan, önceki sürümün) paket adıyla eşleşir
        assertEquals(listOf("eski"), ids(Accounts.list(hesaplar, "com.ornek.eski", null, trustedDomain = false, emptyMap(), setOf(sahte), site).matched))
        // Bekleyen bağlantının özeti de denetlenir
        val bekleyen = mapOf("eski" to listOf(AppLink("com.ornek.yeni", setOf(gercek))))
        assertEquals(listOf("eski"), ids(Accounts.list(hesaplar, "com.ornek.yeni", null, trustedDomain = false, bekleyen, setOf(gercek), site).matched))
        assertEquals(emptyList<String>(), ids(Accounts.list(hesaplar, "com.ornek.yeni", null, trustedDomain = false, bekleyen, setOf(sahte), site).matched))
    }

    @Test
    fun `güvenilen tarayıcıda siteye uyan hesap sorusuz, aranıp seçilen başka sitenin hesabı onayla doldurulmalı (H5)`() {
        val list = Accounts.list(all, "com.android.chrome", "github.com", trustedDomain = true, emptyMap(), emptySet(), site)
        val gh = all.first { it.id == "gh" }
        val slack = all.first { it.id == "slack" }
        assertNull(Accounts.fillCheck(gh, list, trustedDomain = true, page = "github.com", linked = false, linkable = false))
        assertEquals(FillCheck.OtherSite("github.com"), Accounts.fillCheck(slack, list, trustedDomain = true, page = "github.com", linked = false, linkable = false))
        // Sayfası bilinmeyen tarayıcı isteğinde karşılaştırılacak site yok
        assertNull(Accounts.fillCheck(slack, list, trustedDomain = true, page = null, linked = false, linkable = false))
    }

    @Test
    fun `öneriden seçilen hesap yeniden denetlenmeli, site, uygulama ve imza isteğe uymalı (H12)`() {
        val gh = all.first { it.id == "gh" }
        val isbank = all.first { it.id == "is" }
        // Güvenilen tarayıcıda sayfanın sitesi: başka sitenin hesabı uymaz
        assertTrue(Accounts.fits(gh, "com.android.chrome", "gist.github.com", trustedDomain = true, emptyMap(), emptySet(), site))
        assertFalse(Accounts.fits(gh, "com.android.chrome", "github-giris.com", trustedDomain = true, emptyMap(), emptySet(), site))
        // Uygulamada bağlı uygulama ya da bekleyen bağlantı; bağlı olmayan uygulama uymaz
        assertTrue(Accounts.fits(isbank, "com.pozitron.iscep", null, trustedDomain = false, emptyMap(), emptySet(), site))
        assertFalse(Accounts.fits(isbank, "com.ornek.sahte", null, trustedDomain = false, emptyMap(), emptySet(), site))
        assertTrue(Accounts.fits(gh, "com.ornek", null, trustedDomain = false, mapOf("gh" to listOf(AppLink("com.ornek"))), emptySet(), site))
        // Uygulamanın kendi web görünümündeki sayfa: bildirdiği site doğrulanmadığı için yetmez, bağlıysa sitesi de uymalı
        assertFalse(Accounts.fits(gh, "com.ornek.webview", "github.com", trustedDomain = false, emptyMap(), emptySet(), site))
        assertFalse(Accounts.fits(isbank, "com.pozitron.iscep", "kotu.com", trustedDomain = false, emptyMap(), emptySet(), site))
        // İmza özeti olan bağ: aynı paket adlı başka imzalı uygulama uymaz (O11)
        val insta = VaultCrypto.entry("insta", "deniz", true, "Instagram", null, listOf("com.instagram.android"), mapOf("com.instagram.android" to listOf(imza("AB"))))
        assertTrue(Accounts.fits(insta, "com.instagram.android", null, trustedDomain = false, emptyMap(), setOf(imza("AB")), site))
        assertFalse(Accounts.fits(insta, "com.instagram.android", null, trustedDomain = false, emptyMap(), setOf(imza("EE")), site))
        // list'in uyanlarıyla aynı kural
        val list = Accounts.list(all, "com.android.chrome", "github.com", trustedDomain = true, emptyMap(), emptySet(), site)
        val fitting = all.filter { Accounts.fits(it, "com.android.chrome", "github.com", trustedDomain = true, emptyMap(), emptySet(), site) }
        assertEquals(ids(list.matched).toSet(), ids(fitting).toSet())
    }

    @Test
    fun `imzasıyla bağlı olmayan uygulamaya onaysız doldurulmamalı, bağlı uygulamaya sorusuz (H4)`() {
        val list = Accounts.list(all, "com.ornek.sahte", "github.com", trustedDomain = false, emptyMap(), emptySet(), site)
        val gh = all.first { it.id == "gh" }
        // Uygulamanın kendisinin bildirdiği sayfaya uyan hesap da doğrulanmış değil: bildirilen sayfa yazılır
        assertEquals(listOf("gist", "gh"), ids(list.suggested))
        assertEquals(FillCheck.Unverified("github.com", canLink = true), Accounts.fillCheck(gh, list, trustedDomain = false, page = "github.com", linked = false, linkable = true))
        // Her web adresini açtığını bildiren uygulama tarayıcı sayılmaz; yalnız bağlamak önerilmez
        assertEquals(FillCheck.Unverified("github.com", canLink = false), Accounts.fillCheck(gh, list, trustedDomain = false, page = "github.com", linked = false, linkable = false))
        assertEquals(FillCheck.Unverified(null, canLink = true), Accounts.fillCheck(gh, list, trustedDomain = false, page = null, linked = false, linkable = true))
        assertNull(Accounts.fillCheck(gh, list, trustedDomain = false, page = null, linked = true, linkable = true))
    }
}
