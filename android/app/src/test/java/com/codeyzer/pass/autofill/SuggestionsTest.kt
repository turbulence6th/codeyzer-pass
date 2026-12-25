package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.VaultCrypto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt). */
private fun imza(bayt: String) = List(32) { bayt }.joinToString(":")

class SuggestionsTest {
    private val site = SitesTest.list::site

    /** Uygulamanın yazdığı biçim (src/app/autofill.ts › autofillIdentities, apps: true). */
    private val identities = """
        [
          {"id": "gh", "user": "deniz", "host": "github.com", "title": "GitHub"},
          {"id": "blog", "user": "deniz", "host": "deniz.github.io", "title": "Blog"},
          {"id": "li", "user": "deniz@ornek.com", "host": "linkedin.com", "title": "LinkedIn", "apps": ["com.linkedin.android"]},
          {"id": "banka", "user": "12345678901", "host": "", "title": "Banka", "apps": ["com.ornek.banka", "com.ornek.banka.kurumsal"]},
          {"id": "aws", "user": "", "host": "amazon.com", "password": false, "otpLabel": "AWS", "title": "AWS"}
        ]
    """.trimIndent()

    private fun ids(list: List<Suggestion>) = list.map { it.id }

    @Test
    fun `uygulamanın yazdığı kimlikler okunmalı, parolasız kayıt önerilmemeli`() {
        val suggestions = Suggestions.fromIdentities(identities)
        assertEquals(listOf("gh", "blog", "li", "banka"), ids(suggestions))
        assertEquals(Suggestion("banka", "Banka", "12345678901", null, listOf("com.ornek.banka", "com.ornek.banka.kurumsal")), suggestions[3])
        // Birden çok uygulamaya bağlı hesap her birinde önerilir (inceleme bulgusu O4)
        for (app in listOf("com.ornek.banka", "com.ornek.banka.kurumsal")) {
            assertEquals(listOf("banka"), ids(Suggestions.matching(suggestions, app, emptySet(), null, trustedDomain = false, unsecuredPage = false, site = site)))
        }
        assertEquals(Suggestion("gh", "GitHub", "deniz", "github.com", emptyList()), suggestions[0])
        // Diske yazılan biçimden aynısı geri okunmalı
        assertEquals(suggestions, Suggestions.decode(Suggestions.encode(suggestions)))
    }

    @Test
    fun `kullanıcı adı olmayan parolalı kayıt kaydın adıyla önerilmeli (passwordLabel, 23 Aralık 2026)`() {
        val pin = Suggestions.fromIdentities("""[{"id": "pin", "user": "", "host": "banka.com.tr", "passwordLabel": "Banka PIN", "title": "Banka PIN"}]""")
        assertEquals(listOf(Suggestion("pin", "Banka PIN", "", "banka.com.tr", emptyList())), pin)
        assertEquals(listOf("pin"), ids(Suggestions.matching(pin, "com.android.chrome", emptySet(), "giris.banka.com.tr", trustedDomain = true, unsecuredPage = false, site = site)))
    }

    @Test
    fun `listeye sadece adı sayfanın sitesiyle biten kayıtlar için bakılmalı`() {
        // Eski bir kayıt alt alan adıyla, büyük harfle ve sonda noktayla yazılmış olsa da uyar
        val all = Suggestions.fromIdentities(identities) + Suggestion("gist", "Gist", "deniz", "Gist.GitHub.com.", emptyList())
        val asked = mutableListOf<String>()
        val matched = Suggestions.matching(all, "com.android.chrome", emptySet(), "github.com", trustedDomain = true, unsecuredPage = false) { host -> asked += host; site(host) }
        assertEquals(listOf("gist", "gh"), ids(matched))
        // Sayfanın kendisi, github.com ve Gist.GitHub.com.; deniz.github.io ve linkedin.com'a bakılmaz
        assertEquals(listOf("github.com", "github.com", "Gist.GitHub.com."), asked)
    }

    @Test
    fun `tarayıcıda sayfanın sitesine, uygulamada bağlı uygulamaya uyanlar önerilmeli`() {
        val all = Suggestions.fromIdentities(identities)
        assertEquals(listOf("gh"), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "gist.github.com", trustedDomain = true, unsecuredPage = false, site = site)))
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "kotu.github.io", trustedDomain = true, unsecuredPage = false, site = site)))
        assertEquals(listOf("blog"), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "deniz.github.io", trustedDomain = true, unsecuredPage = false, site = site)))
        assertEquals(listOf("li"), ids(Suggestions.matching(all, "com.linkedin.android", emptySet(), null, trustedDomain = false, unsecuredPage = false, site = site)))
        assertEquals(listOf("banka"), ids(Suggestions.matching(all, "com.ornek.banka", emptySet(), null, trustedDomain = false, unsecuredPage = false, site = site)))
    }

    @Test
    fun `bağlı sitenin hesabı sayfanın kendi hesaplarından sonra, bağlı diye işaretli önerilmeli - CHROME_EKLENTISI 6_15`() {
        val all = listOf(
            Suggestion("steam", "Steam", "oyuncu", "steampowered.com", emptyList()),
            Suggestion("topluluk", "Topluluk", "deniz", "steamcommunity.com", emptyList()),
            Suggestion("gh", "GitHub", "deniz", "github.com", emptyList()),
            Suggestion("eski", "Discord eski", "eski", "discordapp.com", emptyList()),
            Suggestion("uyg", "Steam uygulama", "oyuncu", "steampowered.com", listOf("com.valvesoftware.android.steam.community")),
        )
        val bagli = LinkedSitesTest.list::linked
        val community = Suggestions.matching(all, "com.android.chrome", emptySet(), "help.steamcommunity.com", trustedDomain = true, unsecuredPage = false, site = site, linked = bagli)
        assertEquals(listOf("topluluk", "steam", "uyg"), ids(community))
        assertEquals(listOf(false, true, true), community.map { it.linked })
        // Tek yönlü bağ: discordapp.com'un hesabı discord.com'da, tersi yok
        assertEquals(listOf("eski"), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "discord.com", trustedDomain = true, unsecuredPage = false, site = site, linked = bagli)))
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "github.com", trustedDomain = true, unsecuredPage = false, site = site, linked = bagli).filter { it.linked }))
        // Doğrulanmamış uygulamanın bildirdiği sayfada bağlı site önerilmez (sayfanın kendi sitesi de önerilmez)
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.ornek.tarayici", emptySet(), "steamcommunity.com", trustedDomain = false, unsecuredPage = false, site = site, linked = bagli)))
        // Bağlı hesap tek olsa da "Codeyzer Pass ile doldur" onu sormadan doldurmaz: öneride kaydın sitesi görünmeli
        val tek = community.filter { it.id == "steam" }
        assertEquals(listOf(Offer.Fill(null)), Suggestions.offers(tek, inlineSlots = 1))
        assertEquals(tek.map(Offer::Account) + Offer.Search, Suggestions.offers(tek, inlineSlots = 3))
        // İşaret depoya yazılmaz
        assertEquals(Suggestions.encode(listOf(tek.single().copy(linked = false))), Suggestions.encode(tek))
    }

    @Test
    fun `Apple yalnız alt alanı yazdıysa sayfanın o alanda olması gerekir - kilitliyken kaydın yalnız sitesi bilinir`() {
        val all = listOf(
            Suggestion("heroku", "Heroku", "gelistirici", "heroku.com", emptyList()),
            // Öneride kaydın sitesi yazar (soundok.koivis.com → koivis.com): kayıt tarafındaki alan bilinmez, bağ kurulmaz
            Suggestion("soundok", "Soundok", "dinleyici", "koivis.com", emptyList()),
        )
        val linked = LinkedSitesTest.list::linked
        val bagli = { page: String -> ids(Suggestions.matching(all, "com.android.chrome", emptySet(), page, trustedDomain = true, unsecuredPage = false, site = site, linked = linked)) }
        assertEquals(listOf("heroku"), bagli("verify.salesforce.com"))
        assertEquals(emptyList<String>(), bagli("evilcorp.my.salesforce.com"))
        assertEquals(emptyList<String>(), bagli("soundok.music"))
    }

    @Test
    fun `başka bir uygulamanın web görünümündeki sayfaya uyanlar kilit açılmadan önerilmemeli`() {
        val all = Suggestions.fromIdentities(identities)
        // Tarayıcı değil: bildirdiği site önerilmez (AutoSpill), sadece kendisine bağlı hesaplar
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.ornek.webview", emptySet(), "github.com", trustedDomain = false, unsecuredPage = false, site = site)))
        // Bağlı hesap da uygulamanın web görünümündeki başka sitede önerilmez (O1: uygulama içi tarayıcıda oltalama
        // sayfası); uygulamanın kendi sitesinde ve adresi olmayan kayıtta önerilir
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.linkedin.android", emptySet(), "github.com", trustedDomain = false, unsecuredPage = false, site = site)))
        assertEquals(listOf("li"), ids(Suggestions.matching(all, "com.linkedin.android", emptySet(), "www.linkedin.com", trustedDomain = false, unsecuredPage = false, site = site)))
        assertEquals(listOf("banka"), ids(Suggestions.matching(all, "com.ornek.banka", emptySet(), "banka-giris.com", trustedDomain = false, unsecuredPage = false, site = site)))
    }

    @Test
    fun `şifrelenmemiş sayfada kilit açılmadan sadece http ile kaydedilen hesaplar önerilmeli`() {
        val all = Suggestions.fromIdentities(identities) + Suggestion("eski", "Eski GitHub", "deniz", "github.com", emptyList(), http = true)
        assertEquals(listOf("eski"), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "github.com", trustedDomain = true, unsecuredPage = true, site = site)))
        assertEquals(listOf("eski", "gh"), ids(Suggestions.matching(all, "com.android.chrome", emptySet(), "github.com", trustedDomain = true, unsecuredPage = false, site = site)))
        // Uygulamaya bağlı hesap da aynı kurala uyar
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.linkedin.android", emptySet(), "www.linkedin.com", trustedDomain = false, unsecuredPage = true, site = site)))
    }

    @Test
    fun `http ile kaydedilen hesabın işareti okunmalı, diske yazılan biçimde kalmalı, bağlanınca taşınmalı`() {
        val suggestions = Suggestions.fromIdentities(
            """[{"id": "eski", "user": "deniz", "host": "eskisite.com", "title": "Eski site", "http": true},
               {"id": "gh", "user": "deniz", "host": "github.com", "title": "GitHub"}]""",
        )
        assertEquals(listOf(true, false), suggestions.map { it.http })
        assertEquals(suggestions, Suggestions.decode(Suggestions.encode(suggestions)))
        // Önceki sürümün yazdığı depo (işaretsiz) okunur: işaret yoksa şifrelenmemiş sayfada önerilmez
        assertEquals(false, Suggestions.decode("""[{"id":"gh","title":"GitHub","user":"deniz","site":"github.com","apps":[]}]""").single().http)
        val eski = VaultCrypto.entry("eski2", "deniz", true, "Eski", "http://eskisite.com", emptyList())
        assertTrue(Suggestions.linked(emptyList(), eski, "eskisite.com", "com.ornek").single().http)
    }

    @Test
    fun `doldurma ekranında bağlanan hesap önerilere eklenmeli`() {
        val all = Suggestions.fromIdentities(identities)
        val second = VaultCrypto.entry("li2", "ikinci@ornek.com", true, "LinkedIn (iş)", "https://www.linkedin.com", emptyList())
        // Önerilerde olmayan hesap (uygulama henüz yazmadı) kayıttan eklenir
        val linked = Suggestions.linked(all, second, "linkedin.com", "com.linkedin.android")
        assertEquals(listOf("li", "li2"), ids(Suggestions.matching(linked, "com.linkedin.android", emptySet(), null, trustedDomain = false, unsecuredPage = false, site = site)))
        // Var olan hesaba uygulama eklenir, iki kez eklenmez
        val gh = VaultCrypto.entry("gh", "deniz", true, "GitHub", "github.com", emptyList())
        val twice = Suggestions.linked(Suggestions.linked(all, gh, "github.com", "com.github.android"), gh, "github.com", "com.github.android")
        assertEquals(listOf("com.github.android"), twice.first { it.id == "gh" }.apps)
        assertEquals(all.size, twice.size)
    }

    @Test
    fun `bağlı uygulamanın imza özeti varsa öneri ancak imzası tutan uygulamada çıkmalı (inceleme bulgusu O11)`() {
        val gercek = imza("AB")
        val sahte = imza("EE")
        val all = Suggestions.fromIdentities(
            """[
              {"id": "insta", "user": "deniz", "host": "instagram.com", "title": "Instagram", "apps": ["com.instagram.android"],
               "appCerts": {"com.instagram.android": ["$gercek", "bozuk"], "com.bagli.degil": ["$gercek"]}},
              {"id": "eski", "user": "deniz", "host": "", "title": "Eski", "apps": ["com.ornek.eski"]}
            ]""",
        )
        assertEquals(mapOf("com.instagram.android" to setOf(gercek)), all.first { it.id == "insta" }.appCerts)
        assertEquals(listOf("insta"), ids(Suggestions.matching(all, "com.instagram.android", setOf(gercek), null, trustedDomain = false, unsecuredPage = false, site = site)))
        assertEquals(emptyList<String>(), ids(Suggestions.matching(all, "com.instagram.android", setOf(sahte), null, trustedDomain = false, unsecuredPage = false, site = site)))
        // Özetsiz bağlantı paket adıyla eşleşir
        assertEquals(listOf("eski"), ids(Suggestions.matching(all, "com.ornek.eski", setOf(sahte), null, trustedDomain = false, unsecuredPage = false, site = site)))
        // Diske yazılan biçimde kalır
        assertEquals(all, Suggestions.decode(Suggestions.encode(all)))
        // Doldurma ekranında bağlanınca uygulamanın özeti de eklenir
        val eski = VaultCrypto.entry("eski", "deniz", true, "Eski", null, listOf("com.ornek.eski"))
        val bagli = Suggestions.linked(all, eski, null, "com.ornek.yeni", listOf(gercek))
        assertEquals(listOf("eski"), ids(Suggestions.matching(bagli, "com.ornek.yeni", setOf(gercek), null, trustedDomain = false, unsecuredPage = false, site = site)))
        assertEquals(emptyList<String>(), ids(Suggestions.matching(bagli, "com.ornek.yeni", setOf(sahte), null, trustedDomain = false, unsecuredPage = false, site = site)))
    }

    @Test
    fun `klavyenin şeridinde tek yer varsa yalnız "Codeyzer Pass ile doldur" önerilmeli (inceleme bulgusu O13)`() {
        val all = Suggestions.fromIdentities(identities)
        val bir = all.filter { it.id == "li" }
        val uc = all.filter { it.id in setOf("gh", "li", "banka") }
        // Şeritte tek yer: hesap o yeri alırsa "Kasada ara" sığmazdı
        assertEquals(listOf(Offer.Fill(bir.single())), Suggestions.offers(bir, inlineSlots = 1))
        assertEquals(listOf(Offer.Fill(null)), Suggestions.offers(uc, inlineSlots = 1))
        // Uyan hesap yok
        assertEquals(listOf(Offer.Fill(null)), Suggestions.offers(emptyList(), inlineSlots = 3))
        // Şeride sığan kadar hesap, sonda "Kasada ara"
        assertEquals(uc.take(2).map(Offer::Account) + Offer.Search, Suggestions.offers(uc, inlineSlots = 3))
        assertEquals(uc.map(Offer::Account) + Offer.Search, Suggestions.offers(uc, inlineSlots = null))
        assertEquals(bir.map(Offer::Account) + Offer.Search, Suggestions.offers(bir, inlineSlots = 2))
    }

    @Test
    fun `emin olunmayan formda uyan hesap yoksa öneri olmamalı (kullanıcının kararı, 23 Aralık 2026)`() {
        val all = Suggestions.fromIdentities(identities)
        val bir = all.filter { it.id == "gh" }
        // Tek e-posta ya da telefon kutusu (ödeme, iletişim, bülten olabilir): "Codeyzer Pass ile doldur" yok
        assertEquals(emptyList<Offer>(), Suggestions.offers(emptyList(), inlineSlots = 3, confident = false))
        assertEquals(emptyList<Offer>(), Suggestions.offers(emptyList(), inlineSlots = 1, confident = false))
        assertEquals(emptyList<Offer>(), Suggestions.offers(emptyList(), inlineSlots = null, confident = false))
        // Uyan hesap varsa öneriler aynı
        assertEquals(bir.map(Offer::Account) + Offer.Search, Suggestions.offers(bir, inlineSlots = 3, confident = false))
        assertEquals(listOf(Offer.Fill(bir.single())), Suggestions.offers(bir, inlineSlots = 1, confident = false))
        // Emin olunan formda (parola kutusu, giriş ekranı) hesap yoksa da "Codeyzer Pass ile doldur"
        assertEquals(listOf(Offer.Fill(null)), Suggestions.offers(emptyList(), inlineSlots = 3, confident = true))
    }

    @Test
    fun `her öneri seçilen hesabı ve listenin açılmasını açıkça taşımalı (inceleme bulgusu H12)`() {
        // Intent.fillIn amaçta olmayan anahtarı ekleyebilir: "Kasada ara"da ve "Codeyzer Pass ile doldur"da kayıt boş yazılır
        val li = Suggestions.fromIdentities(identities).first { it.id == "li" }
        assertEquals(OfferChoice("li", pick = false), Offer.Account(li).choice)
        assertEquals(OfferChoice(null, pick = true), Offer.Search.choice)
        assertEquals(OfferChoice(null, pick = false), Offer.Fill(null).choice)
        // Şeritteki tek yere düşen hesabın adı öneride görünür, seçimi yine etkinlikte yapılır (uyan tek hesap)
        assertEquals(OfferChoice(null, pick = false), Offer.Fill(li).choice)
    }
}
