package com.codeyzer.pass.autofill

import android.content.Context
import com.codeyzer.pass.vault.VaultEntry
import com.codeyzer.pass.vault.VaultCrypto
import com.codeyzer.pass.vault.VaultSecrets
import org.json.JSONArray
import org.json.JSONObject

/**
 * Kilit açılmadan alanın altında önerilen hesap: parola yok. site: kayıt edilebilir alan adı; apps: bağlı uygulamalar;
 * http: hesap http ile kaydedildi (şifrelenmemiş sayfada sadece bunlar önerilir); appCerts: bağlı uygulamaların imza
 * özetleri (AppLinks.allows). linked: matching'in sonucu, sayfanın sitesine bağlı siteden uyuyor (CHROME_EKLENTISI.md
 * 6.15; öneride kaydın sitesi yazılır); depoya yazılmaz.
 */
data class Suggestion(
    val id: String, val title: String, val user: String, val site: String?, val apps: List<String>, val http: Boolean = false,
    val appCerts: Map<String, Set<String>> = emptyMap(), val linked: Boolean = false,
)

/**
 * Önerilerin deposu: iPhone'daki öneri kimliklerinin (ASCredentialIdentityStore) karşılığı. Kasa açıkken uygulama yazar
 * (AutofillService.updateIdentities, src/app/autofill.ts: kasa açılınca ve kayıtlar değişince), doldurma hizmeti kasa
 * kilitliyken okur: hesabın adı, kullanıcı adı, sitesi ve bağlı uygulamaları alanın altında görünür, parola seçilince
 * doğrulamayla açılır. Doğrulamasız Keystore anahtarıyla şifreli (VaultSecrets.sealBackground, ağ sırlarıyla aynı):
 * iPhone'daki gibi kullanıcı adları kilit açılmadan görünür, parolalar değil. Otomatik doldurma kapalıyken tutulmaz.
 */
/** Doldurma cevabındaki öneri: hesap, "Kasada ara" (liste) ya da "Codeyzer Pass ile doldur" (uyan tek hesap sormadan, değilse liste). */
sealed interface Offer {
    data class Account(val suggestion: Suggestion) : Offer
    data object Search : Offer
    /** account: şeritteki tek yere düşen tek uyan hesap (adı öneride görünür); yoksa null. Bağlı sitenin hesabı burada olmaz. */
    data class Fill(val account: Suggestion?) : Offer
}

/**
 * Öneriye dokununca doldurma ekranına giden seçim: önerideki hesap (record) ve uyan tek hesap olsa da listenin açılması
 * (pick). Her öneri ikisini de açıkça taşır (inceleme bulgusu H12): öneriyi açan amaç değiştirilebilir olmalı (sistem
 * doğrulama sonucunu ekler) ve Intent.fillIn yalnız amaçta olmayan anahtarı ekleyebilir; "Kasada ara"ya ya da "Codeyzer
 * Pass ile doldur"a dışarıdan bir hesap eklenemesin. Etkinlik seçilen hesabı ayrıca yeniden denetler (Accounts.fits).
 */
data class OfferChoice(val record: String?, val pick: Boolean)

val Offer.choice: OfferChoice
    get() = when (this) {
        is Offer.Account -> OfferChoice(suggestion.id, pick = false)
        Offer.Search -> OfferChoice(null, pick = true)
        is Offer.Fill -> OfferChoice(null, pick = false)
    }

object Suggestions {
    private const val NAME = "codeyzer.oneriler"
    /** Alanın altında en çok bu kadar hesap; diğerleri "Kasada ara"dan. */
    const val LIMIT = 6

    /**
     * Doldurma cevabının önerileri, sırayla: uyan hesaplar (en çok LIMIT, klavyenin şeridine sığdığı kadar) ve sonda
     * "Kasada ara". Uyan hesap yoksa ya da klavyenin şeridinde tek yer varsa (inlineSlots 1) yalnız "Codeyzer Pass ile
     * doldur": şeritteki tek yeri hesap alınca "Kasada ara" sığmıyordu (inceleme bulgusu O13). inlineSlots: klavyenin
     * gösterebildiği öneri sayısı; klavye şeridi yoksa null. confident: formun giriş formu olduğundan emin miyiz
     * (ScreenForms.confident: parola kutusu ya da açık giriş işareti); değilse (tek e-posta ya da telefon kutusu: ödeme,
     * iletişim, bülten formu olabilir) uyan hesap yokken hiç öneri yoktur (kullanıcının kararı, 23 Aralık 2026).
     */
    fun offers(known: List<Suggestion>, inlineSlots: Int?, confident: Boolean = true): List<Offer> {
        if (known.isEmpty() && !confident) return emptyList()
        // Bağlı sitenin hesabı (6.15) sormadan doldurulmaz: kullanıcı önce kaydın sitesini görmeli, liste açılır
        if (known.isEmpty() || inlineSlots == 1) return listOf(Offer.Fill(known.singleOrNull()?.takeUnless { it.linked }))
        val limit = inlineSlots?.let { minOf(LIMIT, it - 1) } ?: LIMIT
        return known.take(limit.coerceAtLeast(1)).map(Offer::Account) + Offer.Search
    }

    /** Son çözülen öneriler, dosyanın o anki damgasıyla: doldurma isteği her geldiğinde yeniden çözülmesin (Keystore ve JSON). */
    @Volatile
    private var cached: Pair<String, List<Suggestion>>? = null

    fun read(context: Context): List<Suggestion> {
        val stamp = VaultSecrets.stamp(context, NAME) ?: return emptyList<Suggestion>().also { cached = null }
        cached?.let { (cachedStamp, suggestions) -> if (cachedStamp == stamp) return suggestions }
        val suggestions = runCatching { VaultSecrets.openBackground(context, NAME)?.let(::decode) }.getOrNull() ?: return emptyList()
        cached = stamp to suggestions
        return suggestions
    }

    fun write(context: Context, suggestions: List<Suggestion>) {
        if (suggestions.isEmpty()) return clear(context)
        VaultSecrets.sealBackground(context, NAME, encode(suggestions))
    }

    fun clear(context: Context) = VaultSecrets.remove(context, NAME)

    /** Doldurma ekranında hesap uygulamaya bağlanınca: bir dahaki sefere kilit açılmadan önerilsin (uygulama kilidi açınca kaydı zaten yeniden yazar). */
    fun link(context: Context, credential: VaultEntry, site: String?, app: String, certs: Collection<String>) {
        write(context, linked(read(context), credential, site, app, certs))
    }

    fun linked(suggestions: List<Suggestion>, credential: VaultEntry, site: String?, app: String, certs: Collection<String> = emptyList()): List<Suggestion> {
        val existing = suggestions.firstOrNull { it.id == credential.id }
        val updated = (existing ?: Suggestion(credential.id, credential.title, credential.username, site, emptyList(), credential.http, credential.appCerts))
            .let { suggestion ->
                val added = certs.filter(AppLinks::isFingerprint)
                val appCerts = if (added.isEmpty()) suggestion.appCerts else suggestion.appCerts + (app to (suggestion.appCerts[app].orEmpty() + added))
                suggestion.copy(apps = (suggestion.apps + app).distinct(), appCerts = appCerts)
            }
        return suggestions.filter { it.id != credential.id } + updated
    }

    /**
     * Uygulamanın yazdığı öneri kimlikleri (AutofillIdentity: id, user, host, password, title, apps, appCerts, http): parolası olmayan kayıt
     * (sadece doğrulama kodu) önerilmez, Android henüz kod doldurmuyor.
     */
    fun fromIdentities(json: String): List<Suggestion> {
        val identities = JSONArray(json)
        return (0 until identities.length()).mapNotNull { index ->
            val identity = identities.optJSONObject(index) ?: return@mapNotNull null
            if (identity.has("password") && !identity.optBoolean("password", true)) return@mapNotNull null
            val id = identity.optString("id").ifEmpty { return@mapNotNull null }
            val site = identity.optString("host").ifEmpty { null }
            val names = identity.optJSONArray("apps")
            val apps = (0 until (names?.length() ?: 0)).mapNotNull { (names?.opt(it) as? String)?.ifEmpty { null } }.distinct()
            val title = identity.optString("title").ifEmpty { site ?: apps.firstOrNull() ?: return@mapNotNull null }
            Suggestion(id, title, identity.optString("user"), site, apps, identity.optBoolean("http"), certsOf(identity.optJSONObject("appCerts"), apps))
        }
    }

    /**
     * Doldurmayı isteyen yere uyanlar (Accounts.list'in kuralı): imzası doğrulanan tarayıcıda sayfanın sitesi, uygulamada
     * bağlı uygulama; uygulama bir sayfa bildirdiyse bağlı hesabın sitesi o sayfanınki olmalı (adresi yoksa olur). Başka
     * bir uygulamanın bildirdiği sayfanın sitesi önerilmez (AutoSpill): o hesaplar "Kasada ara"da. Bağlı uygulamanın imza
     * özeti varsa isteyen uygulamanın imzası tutmalı (fingerprints; inceleme bulgusu O11). Şifrelenmemiş sayfada
     * (unsecuredPage) sadece http ile kaydedilen hesaplar önerilir; öbürleri listeden, onayla doldurulur. site: kayıt
     * edilebilir alan adı (PublicSuffixList.site); sadece sayfa bildirilince çağrılır, liste ancak o zaman yüklenir.
     * Güvenilen tarayıcıda bağlı sitelerin hesapları (CHROME_EKLENTISI.md 6.15; linked: kaydın alan adı sayfanınkine bağlı mı,
     * LinkedSites.linked) sayfanın kendi hesaplarından sonra, linked işaretli gelir. Öneride kaydın yalnız sitesi durur
     * (soundok.koivis.com → koivis.com): Apple'ın yalnız alt alanını yazdığı kayıt tarafı adı kilitliyken uymaz, hesap
     * kasada aranınca (Accounts, kaydın tam alan adıyla) bulunur.
     */
    fun matching(
        all: List<Suggestion>,
        packageName: String,
        fingerprints: Set<String>,
        webDomain: String?,
        trustedDomain: Boolean,
        unsecuredPage: Boolean,
        linked: (record: String, page: String) -> Boolean = { _, _ -> false },
        site: (String) -> String,
    ): List<Suggestion> {
        val pageHost = VaultCrypto.hostOf(webDomain)
        val page = pageHost?.let(site)
        val order = compareBy<Suggestion>({ it.title.lowercase() }, { it.user.lowercase() })
        if (trustedDomain && pageHost != null && page != null) {
            val own = all.filter { it.site != null && sameSite(it.site, page, site) }
            val others = (all - own.toSet()).filter { suggestion -> suggestion.site != null && linked(suggestion.site, pageHost) }
            return own.filter { !unsecuredPage || it.http }.sortedWith(order) +
                others.filter { !unsecuredPage || it.http }.sortedWith(order).map { it.copy(linked = true) }
        }
        val matched = when {
            // Uygulama içi tarayıcıda başka bir site (oltalama): bağlı hesap ona gitmez
            page != null -> all.filter { inApp(it, packageName, fingerprints) && (it.site == null || sameSite(it.site, page, site)) }
            else -> all.filter { inApp(it, packageName, fingerprints) }
        }
        return matched.filter { !unsecuredPage || it.http }.sortedWith(order)
    }

    private fun inApp(suggestion: Suggestion, packageName: String, fingerprints: Set<String>): Boolean =
        AppLinks.allows(suggestion.apps, suggestion.appCerts, emptyList(), packageName, fingerprints)

    /** Bağlı uygulamaların geçerli imza özetleri (paket adı → SHA-256 listesi); bozuk alan yok sayılır. */
    private fun certsOf(json: JSONObject?, apps: List<String>): Map<String, Set<String>> {
        json ?: return emptyMap()
        return apps.associateWith { name ->
            val list = json.optJSONArray(name)
            (0 until (list?.length() ?: 0)).mapNotNull { list?.opt(it) as? String }.filter(AppLinks::isFingerprint).toSet()
        }.filterValues { it.isNotEmpty() }
    }

    /**
     * Kaydın sitesi sayfanınki mi. Kayıt edilebilir alan adı adın sonudur: ad sayfanın sitesi ya da onun bir alt alanı
     * değilse listeye bakmaya gerek yok. Bütün kayıtlar için bakmak (190 kayıt) her istekte 50 ms sürüyordu.
     */
    private fun sameSite(host: String, page: String, site: (String) -> String): Boolean {
        val name = host.trim().trimEnd('.').lowercase()
        if (name.all { it.code < 0x80 } && name != page && !name.endsWith(".$page")) return false
        return site(host) == page
    }

    fun encode(suggestions: List<Suggestion>): String = JSONArray(suggestions.map { suggestion ->
        JSONObject().put("id", suggestion.id).put("title", suggestion.title).put("user", suggestion.user)
            .put("site", suggestion.site ?: JSONObject.NULL).put("apps", JSONArray(suggestion.apps))
            .apply { if (suggestion.http) put("http", true) }
            .apply {
                if (suggestion.appCerts.isNotEmpty()) put("appCerts", JSONObject().apply { suggestion.appCerts.forEach { (name, certs) -> put(name, JSONArray(certs.toList())) } })
            }
    }).toString()

    fun decode(json: String): List<Suggestion> {
        val items = JSONArray(json)
        return (0 until items.length()).mapNotNull { index ->
            val item = items.optJSONObject(index) ?: return@mapNotNull null
            val apps = item.optJSONArray("apps")
            val names = (0 until (apps?.length() ?: 0)).mapNotNull { apps?.optString(it)?.ifEmpty { null } }
            Suggestion(
                id = item.getString("id"),
                title = item.getString("title"),
                user = item.optString("user"),
                site = if (item.isNull("site")) null else item.optString("site").ifEmpty { null },
                apps = names,
                // Önceki sürümün yazdığı depoda yok: şifrelenmemiş sayfada önerilmez
                http = item.optBoolean("http"),
                appCerts = certsOf(item.optJSONObject("appCerts"), names),
            )
        }
    }
}
