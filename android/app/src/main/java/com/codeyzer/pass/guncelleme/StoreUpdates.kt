package com.codeyzer.pass.guncelleme

import org.json.JSONObject

/**
 * Yeni sürüm denetiminin kararları (StoreUpdatePlugin; arayüzde StoreUpdate; DUYURU_BILDIRIMLERI.md 17): sistemle ve ağla
 * konuşan kısım eklentide, burada yalnız düz değerler (AGENTS.md 9). Mağazada yayındaki sürüm, GitHub'daki son sürümün ortak
 * sürüm dosyasından (surumler.json; masaüstü de güncellemesini oradan denetler) okunur: mağaza onaylayınca o satırı biz
 * güncelleriz. Hangi satırın okunacağını kurulum kaynağı belirler (Google Play ya da AppGallery); elle ya da bilinmeyen
 * kaynaktan kurulan uygulama denetlenmez. Dosya yalnız sürüm numarası taşır; "Güncelle" aşağıdaki sabit mağaza adresini açar.
 * Kurulu sürümle karşılaştırma arayüzde (src/services/update/storeUpdateService.ts). Sözleşme: test-verileri/surumler/.
 */
object StoreUpdates {
    const val PACKAGE = "com.codeyzer.pass"
    const val PLAY_STORE = "com.android.vending"
    const val HUAWEI_APP_MARKET = "com.huawei.appmarket"

    /** Ortak sürüm dosyası: yayın deposunun (desktop/package.json › build.publish) son sürümünde; test depoyla kilitler. */
    const val VERSIONS_URL = "https://github.com/turbulence6th/codeyzer-pass/releases/latest/download/surumler.json"

    /** Dosya küçüktür: fazlası okunmaz. */
    const val MAX_BYTES = 64 * 1024

    /**
     * Mağaza: dosyadaki satırı ve uygulamanın sayfası, sırayla denenir (adres, açacak paket). Önce mağazanın uygulaması (paket
     * sabit: başka bir mağaza, ör. Xiaomi'nin GetApps'i araya girmesin; AppGallery'nin biçimi Codeyzer Screen'de Huawei
     * cihazında denendi), açılamazsa tarayıcıda.
     */
    enum class Store(val key: String, val pages: List<Pair<String, String?>>) {
        GOOGLE_PLAY(
            "googlePlay",
            listOf("market://details?id=$PACKAGE" to PLAY_STORE, "https://play.google.com/store/apps/details?id=$PACKAGE" to null),
        ),
        APP_GALLERY(
            "appGallery",
            listOf("appmarket://details?id=$PACKAGE" to HUAWEI_APP_MARKET, "https://appgallery.huawei.com/app/C120092289" to null),
        ),
    }

    /** Kurulum kaynağından mağaza; elle, adb'yle ya da bilinmeyen bir kaynaktan kurulan için null (denetlenmez). */
    fun store(installer: String?): Store? = when (installer) {
        PLAY_STORE -> Store.GOOGLE_PLAY
        HUAWEI_APP_MARKET -> Store.APP_GALLERY
        else -> null
    }

    /** Eklentinin cevabı (arayüzdeki StoreUpdatePlugin.check ile aynı alanlar). */
    data class Answer(val state: String, val version: String? = null) {
        companion object {
            val NONE = Answer("none")
            val ERROR = Answer("error")
            val UNSUPPORTED = Answer("unsupported")
        }
    }

    /**
     * Dosyanın cevabından: 200 ve bu mağazanın satırı geçerli bir sürümse found; dosya yoksa (404, henüz yayımlanmadı) ya da
     * satır yoksa veya geçersizse none; başka durum ya da okunamayan dosya error.
     */
    fun answer(status: Int, body: String?, store: Store): Answer {
        if (status == 404) return Answer.NONE
        if (status != 200 || body == null) return Answer.ERROR
        val versions = parse(body) ?: return Answer.ERROR
        return versions[store.key]?.let { Answer("found", it) } ?: Answer.NONE
    }

    /** Dosyadaki geçerli satırlar (mağaza anahtarı → sürüm); JSON nesnesi değilse null. */
    fun parse(body: String): Map<String, String>? {
        val json = runCatching { JSONObject(body) }.getOrNull() ?: return null
        return Store.values().mapNotNull { store ->
            (json.opt(store.key) as? String)?.takeIf(::isVersion)?.let { store.key to it }
        }.toMap()
    }

    /** Noktalı sayılar (4.0.1); dosyadan başka bir şey arayüze geçmez. */
    fun isVersion(text: String): Boolean = text.length <= 32 && Regex("[0-9]+(\\.[0-9]+){0,3}").matches(text)
}
