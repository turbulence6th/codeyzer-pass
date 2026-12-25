package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.VaultEntry
import com.codeyzer.pass.vault.VaultCrypto

/**
 * matched: doldurmayı isteyen siteye ya da uygulamaya uyan hesaplar (tek hesap uyuyorsa sormadan doldurulur); suggested:
 * başka bir uygulamanın bildirdiği sayfanın sitesine uyanlar (sadece seçilince doldurulur); others: kalanlar; linked:
 * güvenilen tarayıcıda sayfanın sitesine bağlı sitelerin hesapları (CHROME_EKLENTISI.md 6.15): listede uyanların altında
 * kendi siteleriyle, seçilince onaysız doldurulur ama tek olsa da sormadan doldurulmaz.
 */
data class AccountList(
    val matched: List<VaultEntry>,
    val suggested: List<VaultEntry>,
    val others: List<VaultEntry>,
    val linked: List<VaultEntry> = emptyList(),
)

/** Panelden seçilen hesabı doldurmadan önce sorulacak onay (Accounts.fillCheck; inceleme bulguları H4, H5). */
sealed interface FillCheck {
    /** İmzası doğrulanan tarayıcıda sayfanın sitesine (site) uymayan hesap: sayfa o sitenin taklidi olabilir. */
    data class OtherSite(val site: String) : FillCheck

    /**
     * Hesap bu uygulamaya imzasıyla bağlı değil: uygulama doldurulanı okuyabilir. page: uygulamanın kendisinin bildirdiği
     * sayfa (doğrulanmadı); canLink: bağlamak önerilir mi (tarayıcı gibi her web adresini açan uygulamaya bağlanmaz).
     */
    data class Unverified(val page: String?, val canLink: Boolean) : FillCheck
}

object Accounts {
    /**
     * Sayfanın alan adına güvenilen tarayıcıda (TrustedBrowsers) sayfanın sitesine uyanlar: Chrome eklentisi ve iPhone'la
     * aynı kural, gist.github.com sayfasında github.com hesapları. Uygulamada kaydın uygulamalarından birine ya da bekleyen
     * bağlantıya (AppLinks) uyanlar, bağlantıda imza özeti varsa uygulamanın imzası tutmalı (fingerprints: isteyen
     * uygulamanın sertifika özetleri; inceleme bulgusu O11); uygulama bir sayfa bildirdiyse (kendi web görünümü) bağlı hesabın sitesi o sayfanınki olmalı,
     * adresi olmayan kaydın karşılaştırılacak sitesi yoktur: uygulama içi tarayıcıda açılan başka bir site (oltalama) bağlı
     * hesabı alamaz. Uygulamanın kendi web görünümündeki sayfanın sitesine uyanlar sadece öneridir. site: kayıt edilebilir
     * alan adı (PublicSuffixList.site). linked: kaydın alan adı sayfanınkine bağlı mı (LinkedSites.linked; yalnız güvenilen
     * tarayıcıda sorulur). Silinmiş kayıtlar zaten listede yoktur.
     */
    fun list(
        all: List<VaultEntry>,
        packageName: String?,
        webDomain: String?,
        trustedDomain: Boolean,
        links: Map<String, List<AppLink>>,
        fingerprints: Set<String>,
        site: (String) -> String,
        linked: (record: String, page: String) -> Boolean = { _, _ -> false },
    ): AccountList {
        val place = Place(packageName, webDomain, trustedDomain, links, fingerprints, site, linked)
        val matched = all.filter(place::matches)
        val linkedOnes = (all - matched.toSet()).filter(place::linked)
        val rest = all - matched.toSet() - linkedOnes.toSet()
        val suggested = if (trustedDomain) emptyList() else rest.filter(place::onPage)
        val order = compareBy<VaultEntry>({ it.title.lowercase() }, { it.username.lowercase() })
        return AccountList(matched.sortedWith(order), suggested.sortedWith(order), (rest - suggested.toSet()).sortedWith(order), linkedOnes.sortedWith(order))
    }

    /**
     * Hesap doldurmayı isteyen yere uyuyor mu: list'in "matched" kuralı (site, uygulama ve imza). Alanın altındaki öneriden
     * seçilen hesap doldurulmadan önce bununla yeniden denetlenir (inceleme bulgusu H12): öneriyi açan amaçta kayıt
     * kimliği dışarıdan değiştirilemese de karar, kaydın kendisine bakılarak etkinlikte verilir. Uymuyorsa liste açılır,
     * hesap gerekirse onayla doldurulur (fillCheck). Bağlı sitenin hesabı da uyar: öneride kaydın kendi sitesi yazıyordu.
     */
    fun fits(
        credential: VaultEntry,
        packageName: String?,
        webDomain: String?,
        trustedDomain: Boolean,
        links: Map<String, List<AppLink>>,
        fingerprints: Set<String>,
        site: (String) -> String,
        linked: (record: String, page: String) -> Boolean = { _, _ -> false },
    ): Boolean = Place(packageName, webDomain, trustedDomain, links, fingerprints, site, linked).let { it.matches(credential) || it.linked(credential) }

    /** Doldurmayı isteyen yer: sayfanın sitesi (kayıt edilebilir alan adı) bir kez hesaplanır. */
    private class Place(
        private val packageName: String?,
        webDomain: String?,
        private val trustedDomain: Boolean,
        private val links: Map<String, List<AppLink>>,
        private val fingerprints: Set<String>,
        private val site: (String) -> String,
        private val linkedTo: (record: String, page: String) -> Boolean,
    ) {
        private val pageHost = VaultCrypto.hostOf(webDomain)
        private val page = pageHost?.let(site)

        fun onPage(credential: VaultEntry): Boolean = page != null && credential.host?.let(site) == page

        private fun inApp(credential: VaultEntry): Boolean =
            packageName != null && AppLinks.allows(credential.apps, credential.appCerts, links[credential.id].orEmpty(), packageName, fingerprints) &&
                (page == null || credential.host == null || onPage(credential))

        fun matches(credential: VaultEntry): Boolean = if (trustedDomain && page != null) onPage(credential) else inApp(credential)

        /** Güvenilen tarayıcıda kaydın alan adı sayfanınkine bağlı (aynı site değil; liste ancak o zaman yüklenir). */
        fun linked(credential: VaultEntry): Boolean {
            val host = credential.host ?: return false
            return trustedDomain && pageHost != null && !onPage(credential) && linkedTo(host, pageHost)
        }
    }

    /**
     * Şifrelenmemiş sayfaya (http) http ile kaydedilmemiş hesap ancak kullanıcı ayrıca onaylarsa doldurulur: ağı dinleyen
     * biri sayfaya yazılanı okur. Chrome eklentisindeki kural (SiteAccount.unsecured).
     */
    fun needsConfirm(account: VaultEntry, unsecuredPage: Boolean): Boolean = unsecuredPage && !account.http

    /**
     * Panelden seçilen hesabı doldurmadan önce sorulacak onay; sorulmayacaksa null. Alanın altındaki öneriler ve uyan tek
     * hesap buraya gelmez: onlar zaten siteye ya da imzasıyla bağlı uygulamaya uyar.
     * - İmzası doğrulanan tarayıcıda (trustedDomain) sayfanın sitesine (page) uymayan hesap: oltalama sayfasında öneri çıkmaz,
     *   "Kasada ara" bu korumayı sessizce aşmasın (inceleme bulgusu H5; Chrome eklentisinin kuralı, src/ui/fillNotice.ts).
     * - İmzasıyla bağlı olmayan uygulama (linked false): sayfa bildirdiyse adresini kendisi söylüyor, doldurulanı okuyabilir.
     *   Tarayıcı gibi her web adresini açtığını bildiren uygulama da doğrulanmış sayılmaz (inceleme bulgusu H4): onaysız
     *   doldurulmaz, yalnız bağlamak ona önerilmez (linkable).
     */
    fun fillCheck(account: VaultEntry, accounts: AccountList, trustedDomain: Boolean, page: String?, linked: Boolean, linkable: Boolean): FillCheck? =
        when {
            trustedDomain -> if (page != null && (accounts.matched + accounts.linked).none { it.id == account.id }) FillCheck.OtherSite(page) else null
            linked -> null
            else -> FillCheck.Unverified(page, linkable)
        }

    /** Sormadan doldurulacak hesap: liste istenmediyse uyan tek hesap; onay isteyen hesap değil, o zaman liste açılır. */
    fun autoFill(accounts: AccountList, pick: Boolean, unsecuredPage: Boolean): VaultEntry? =
        if (pick) null else accounts.matched.singleOrNull()?.takeUnless { needsConfirm(it, unsecuredPage) }

    /** Aramada başlık, alan adı ve kullanıcı adı; büyük-küçük harf ve Türkçe harfler gözetilmez. */
    fun search(accounts: List<VaultEntry>, query: String): List<VaultEntry> {
        val needle = fold(query.trim())
        if (needle.isEmpty()) return accounts
        return accounts.filter { account -> listOfNotNull(account.title, account.host, account.username).any { fold(it).contains(needle) } }
    }

    // "İ".lowercase() noktalı i'ye (i + birleşen nokta) dönüşürdü: önce düz i yapılır
    private fun fold(text: String): String = text.replace('İ', 'i').lowercase()
        .replace('ı', 'i').replace('ğ', 'g').replace('ü', 'u').replace('ş', 's').replace('ö', 'o').replace('ç', 'c')
}
