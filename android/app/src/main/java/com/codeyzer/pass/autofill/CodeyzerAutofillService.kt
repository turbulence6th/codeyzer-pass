package com.codeyzer.pass.autofill

import android.app.PendingIntent
import android.app.assist.AssistStructure
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.BlendMode
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.CharSequenceTransformation
import android.service.autofill.CustomDescription
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillContext
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.InlinePresentation
import android.service.autofill.SaveCallback
import android.service.autofill.SaveInfo
import android.service.autofill.SaveRequest
import android.util.Log
import android.view.View
import android.view.autofill.AutofillId
import android.view.inputmethod.InlineSuggestionsRequest
import android.widget.RemoteViews
import androidx.annotation.RequiresApi
import androidx.core.os.BundleCompat
import androidx.autofill.inline.UiVersions
import androidx.autofill.inline.v1.InlineSuggestionUi
import com.codeyzer.pass.MainActivity
import com.codeyzer.pass.R
import com.codeyzer.pass.dil.AppTexts
import com.codeyzer.pass.vault.VaultCrypto
import com.codeyzer.pass.vault.VaultFiles
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Sistemin otomatik doldurma servisi. Parolalar biyometriye bağlı kasa anahtarıyla açılır; giriş alanının altında uyan
 * hesaplar kilit açılmadan önerilir (iPhone'daki öneriler gibi, Suggestions: ad ve kullanıcı adı, parola değil), sonda
 * "Kasada ara". Öneriye dokununca AutofillActivity kilidi açtırır, hesabı (ya da seçtirdiğini) döndürür, sistem alanları
 * doldurur. Öneri yoksa tek bir "Codeyzer Pass ile doldur".
 * Parolayı kaydetme (SaveInfo): formda parola kutusu varsa sistem gönderimden sonra "Kaydet" önerir; kayıt kasa
 * kilitliyken bu cihazın açık anahtarına mühürlenip bekletilir (SaveSeal, PendingLogins), uygulama kasa açılınca yazar
 * (src/app/savedLogins.ts). Sayfa yalnız imzası doğrulanan tarayıcıdan kaydedilir; anahtarı uygulama bırakmadıysa (kasa
 * kurulmadı) önerilmez.
 * Klavye destekliyorsa (Android 11+, Gboard gibi) öneriler klavyenin öneri şeridindedir: sistemin açılır listesi klavye
 * açıkken alanın üstüne ya da klavyenin arkasına düşüyor, kaydırınca kapanıyordu. Desteklemeyen klavyede liste kalır.
 */
class CodeyzerAutofillService : AutofillService() {
    private val requests = AtomicInteger()
    /**
     * Öneriler (Keystore ve JSON) isteğin geri kalanıyla aynı anda okunur: süreç yeni açılmışsa ikisi de sürer. İkinci iş
     * parçacığı sayfa bildirilince sonek listesini (150 KB) ve bağlı siteleri yükler: onFillRequest ana iş parçacığındadır,
     * listeler tarayıcının imzası denetlenirken hazırlanır (24 Aralık 2026 incelemesi).
     */
    private lateinit var background: ExecutorService

    override fun onCreate() {
        super.onCreate()
        background = Executors.newFixedThreadPool(2)
    }

    override fun onFillRequest(request: FillRequest, cancellationSignal: CancellationSignal, callback: FillCallback) {
        val structure = request.fillContexts.lastOrNull()?.structure ?: return callback.onSuccess(null)
        val app = structure.activityComponent?.packageName
        // Uygulamanın kendi ekranları (kayıt formu) doldurulmaz
        if (app == null || app == packageName) return callback.onSuccess(null)
        val stored = background.submit(Callable { Suggestions.read(this) })
        val views = Screen.views(structure)
        val screen = Screen.of(views)
        val forms = LoginFormParser.read(screen.fields, structure.activityComponent?.className)
        dump(app, structure.activityComponent?.className, views, forms)
        val form = forms.login
        val saveForm = forms.save
        if (form == null && saveForm == null) return callback.onSuccess(null)
        // Sayfanın alan adı ve şeması doldurulan formun belgesinden: başka sitenin çerçevesindeki forma sayfanın hesapları
        // önerilmez (ilk düğümün alan adı alınıyordu)
        val webDomain = forms.domain
        val webScheme = forms.scheme
        // Bir kez yüklenir; yükleme sürerken ana iş parçacığındaki get onu bekler (synchronized)
        if (webDomain != null) background.execute { PublicSuffixList.get(this); LinkedSites.get(this) }
        val username = form?.username?.let(screen.ids::get)
        val password = form?.password?.let(screen.ids::get)
        // Sayfanın alan adına sadece imzası doğrulanan tarayıcıda güvenilir: birinci katta doğrudan, ikinci katta kullanıcı
        // güvendiyse (inceleme bulgusu H22); başka uygulamanın bildirdiği site öneridir. Uygulamaya bağlı hesap da imzası
        // tutarsa önerilir (inceleme bulgusu O11)
        val fingerprints = TrustedBrowsers.certificates(this, app).map(TrustedBrowsers::fingerprint).toSet()
        val trusted = webDomain != null && TrustedBrowsers.trust(this, app, fingerprints) == BrowserTrust.Trusted
        // Şifrelenmemiş sayfa (http, herkese açık site): https'te kaydedilen hesap ancak listeden, onayla doldurulur. Sonek
        // listesi sadece şemada http görülünce yüklenir
        val unsecured = webScheme.equals("http", ignoreCase = true) &&
            PublicSuffixList.get(this).isPublic(VaultCrypto.hostOf(webDomain).orEmpty())
        val inline = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) request.inlineSuggestionsRequest?.let { KeyboardSuggestions(this, it) } else null
        // Önerilerin metinleri uygulamanın dilinde (kullanıcının seçtiği, AGENTS.md 16)
        val text = AppTexts(this)

        /**
         * Öneri: dokununca doğrulama ister, etkinliğin döndürdüğü hesap hemen doldurulur. Her anahtar açıkça yazılır, boş
         * olanlar da (null; inceleme bulgusu H12): sistem kimlik doğrulama sonucunu (EXTRA_ASSIST_STRUCTURE) amaca ekler, amaç
         * bu yüzden değiştirilebilirdir; Intent.fillIn amaçta olan anahtarı ezmez, olmayanı ekler.
         */
        fun dataset(title: String, detail: String?, choice: OfferChoice): Dataset {
            val intent = Intent(this, AutofillActivity::class.java)
                .putExtra(AutofillActivity.EXTRA_APP, app)
                .putExtra(AutofillActivity.EXTRA_DOMAIN, webDomain)
                .putExtra(AutofillActivity.EXTRA_TRUSTED, trusted)
                .putExtra(AutofillActivity.EXTRA_UNSECURED, unsecured)
                .putExtra(AutofillActivity.EXTRA_USERNAME, username)
                .putExtra(AutofillActivity.EXTRA_PASSWORD, password)
                .putExtra(AutofillActivity.EXTRA_RECORD, choice.record)
                .putExtra(AutofillActivity.EXTRA_PICK, choice.pick)
            val flags = PendingIntent.FLAG_CANCEL_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            val sender = PendingIntent.getActivity(this, requests.incrementAndGet(), intent, flags).intentSender
            // Doğrulama önerinin kendisine bağlı. Yanıtın tamamına bağlansaydı sistem sonuç olarak yeni bir öneri listesi
            // beklerdi, seçilen hesabı doldurmazdı
            @Suppress("DEPRECATION")
            return Dataset.Builder(suggestion(this, title, detail)).apply {
                // Değerler kilit açılınca gelir
                listOfNotNull(username, password).forEach { setValue(it, null) }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) inline?.next(title, detail)?.let(::setInlinePresentation)
                setAuthentication(sender)
            }.build()
        }

        val response = FillResponse.Builder()
        // Kaydetme: gönderimden sonra sistem "Kaydet" önerir. Sayfanın sitesine yalnız imzası doğrulanan tarayıcıda güvenilir
        val save = saveForm?.let { form ->
            SaveTarget.of(app, packageName, webDomain, webScheme, trusted, fingerprints)?.let { target -> saveInfo(form, screen, target, text) }
        }
        save?.let { (info, state) -> response.setSaveInfo(info).setClientState(state) }
        // Doldurulacak bir şey yoksa (üyelik formu) yalnız kaydetme önerisi
        if (form == null) return callback.onSuccess(save?.let { response.build() })
        // Kilit açılmadan bilinen hesaplar (uygulamanın yazdığı öneriler): her biri ayrı öneri, sonda bütün kasa
        val all = runCatching { stored.get() }.getOrDefault(emptyList())
        val known = Suggestions.matching(all, app, fingerprints, webDomain, trusted, unsecured, { record, page -> LinkedSites.get(this).linked(record, page) }) { host ->
            PublicSuffixList.get(this).site(host)
        }
        // Klavyenin şeridine sığdığı kadar hesap, sonda "Kasada ara" (Suggestions.offers)
        val slots = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) inline?.max else null
        // Giriş formu olduğundan emin değilsek (tek e-posta ya da telefon kutusu) uyan hesap yokken öneri yok
        val offers = Suggestions.offers(known, slots, forms.confident)
        if (dumping()) Log.d(DUMP_TAG, "öneriler: ${offers.map { it::class.simpleName }}, uyan ${known.size}, güvenilen $trusted")
        if (offers.isEmpty()) return callback.onSuccess(save?.let { response.build() })
        for (offer in offers) when (offer) {
            is Offer.Account -> {
                val account = offer.suggestion
                val name = text.title(account.title)
                val (title, detail) = if (account.user.isNotEmpty()) account.user to name else name to null
                // Bağlı sitenin hesabı (CHROME_EKLENTISI.md 6.15): kaydın kendi sitesi yazılır
                val shown = if (account.linked) listOfNotNull(detail, account.site).joinToString(" · ") else detail
                response.addDataset(dataset(title, shown, offer.choice))
            }
            Offer.Search -> response.addDataset(dataset(text(R.string.autofill_search), null, offer.choice))
            // Öneri yok (uygulama henüz yazmadı ya da uyan hesap yok) ya da şeritte tek yer var: kilit açılınca uyan tek hesap
            // sormadan doldurulur, değilse liste açılır; şifrelenmemiş sayfada https'te kaydedilen hesap için liste açılır
            is Offer.Fill -> {
                val detail = when {
                    unsecured -> text(R.string.autofill_unsecured_connection)
                    offer.account != null -> offer.account.user.ifEmpty { text.title(offer.account.title) }
                    trusted -> VaultCrypto.hostOf(webDomain)
                    else -> null
                }
                response.addDataset(dataset(text(R.string.autofill_fill_with), detail, offer.choice))
            }
        }
        callback.onSuccess(response.build())
    }

    /**
     * Geliştirme derlemesinde, açıkça istenince (`adb shell setprop log.tag.CodeyzerYapi D`) ekranın değersiz yapısı ve
     * sonucu (ScreenDump): cacheDir/yapilar/ altına, `adb exec-out run-as com.codeyzer.pass` ile okunur; sonucun özeti
     * günlüğe. Yayın derlemesinde ve istenmeden hiçbir şey yazılmaz.
     */
    private fun dump(app: String, activity: String?, views: List<ViewInfo>, forms: ScreenForms) {
        if (!dumping()) return
        runCatching {
            val result = ScreenDump.result(forms)
            val json = ScreenDump.json(app, activity, views).put("sonuc", result)
            val dir = java.io.File(cacheDir, "yapilar").apply { mkdirs() }
            val file = java.io.File(dir, "${System.currentTimeMillis()}-$app.json")
            file.writeText(json.toString(1))
            Log.d(DUMP_TAG, "${file.name} $activity $result")
        }.onFailure { Log.d(DUMP_TAG, "yapı yazılamadı", it) }
    }

    private fun dumping() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 && Log.isLoggable(DUMP_TAG, Log.DEBUG)

    override fun onDestroy() {
        background.shutdown()
        super.onDestroy()
    }

    /**
     * Kaydetme önerisi: parola kutusu zorunlu, kullanıcı adı ve mevcut parola isteğe bağlı. Yanında istemci durumu: yalnız
     * formun türü ve alanların kimlikleri (inceleme bulgusu H12). Site, uygulama ve imza özetleri kaydetme isteğinde yapıdan
     * yeniden hesaplanır: durum doğrulama sonucuyla doldurulan uygulamanın sürecinden geçer ve değiştirilebilir; alanlar
     * zaten o uygulamanındır, değerlerini de o verir. Anahtar yoksa (uygulama kasa kurulunca bırakır) önerilmez.
     */
    private fun saveInfo(form: SaveForm, screen: Screen, target: SaveTarget, text: AppTexts): Pair<SaveInfo, Bundle>? {
        if (PendingLogins.saveKey(VaultFiles.of(this).read(PendingLogins.SAVE_KEY)) == null) return null
        val password = screen.ids[form.password]
        val username = form.username?.let(screen.ids::get)
        val current = form.current?.let(screen.ids::get)
        val type = SaveInfo.SAVE_DATA_TYPE_PASSWORD or if (username != null) SaveInfo.SAVE_DATA_TYPE_USERNAME else 0
        val info = SaveInfo.Builder(type, arrayOf(password)).apply {
            listOfNotNull(username, current).takeIf { it.isNotEmpty() }?.let { setOptionalIds(it.toTypedArray()) }
            // Tek etkinlikli uygulamada ve web görünümünde etkinlik bitmez: alanlar kaybolunca da önerilir
            setFlags(SaveInfo.FLAG_SAVE_ON_ALL_VIEWS_INVISIBLE)
            // İkisinden yalnız biri: Android ikisi birlikte verilince SaveInfo.Builder'da IllegalStateException fırlatır ("Can
            // call setDescription() or setCustomDescription(), but not both") ve servis her doldurma isteğinde çöker (28 Kasım
            // 2026'da emülatörde, uçtan uca testte görüldü). Özel açıklama Android 8.1'den; 8.0'da düz metin
            if (Build.VERSION.SDK_INT >= 27) {
                setCustomDescription(saveDescription(target, username, text))
            } else {
                setDescription(text(R.string.autofill_save_description))
            }
        }.build()
        val state = Bundle().apply {
            putString(STATE_KIND, form.kind.value)
            putParcelable(STATE_PASSWORD, password)
            username?.let { putParcelable(STATE_USERNAME, it) }
            current?.let { putParcelable(STATE_CURRENT, it) }
        }
        return info to state
    }

    /**
     * Sistemin kaydetme penceresinde neyin kaydedileceği (inceleme bulgusu H11; SaveDescription): site ya da uygulamanın adı
     * ve kullanıcı adı, altında kasaya ne zaman yazılacağı. Kullanıcı adını sistem pencere açılırken kutunun değerinden yazar;
     * kutu yoksa ya da boşsa "kullanıcı adı yok". Parola gösterilmez.
     */
    @RequiresApi(27)
    private fun saveDescription(target: SaveTarget, username: AutofillId?, text: AppTexts): CustomDescription {
        val place = SaveDescription.place(target, ::appLabel)
        val views = RemoteViews(packageName, R.layout.autofill_save).apply {
            setTextViewText(R.id.save_account, text(R.string.autofill_save_no_username, place))
            setTextViewText(R.id.save_note, text(R.string.autofill_save_description))
        }
        return CustomDescription.Builder(views).apply {
            username?.let { addChild(R.id.save_account, CharSequenceTransformation.Builder(it, SaveDescription.USERNAME, SaveDescription.substitution(place)).build()) }
        }.build()
    }

    /**
     * Kullanıcı sistemin önerisinde "Kaydet" dedi: değerler okunur, bu cihazın açık anahtarına mühürlenir ve bekletilir;
     * uygulama kasa açılınca kayda yazar. Kasa kilitli olabilir, parola diske açık yazılmaz. Site, uygulama ve imza
     * istemci durumundan değil isteğin yapısından (inceleme bulgusu H12): parola kutusunu taşıyan son yapının paketi (sistem
     * denetler), imzası ve bildirdiği sayfa; doldurma isteğindeki kuralla (SaveTarget.of). Yapıların paketi aynı olmalı.
     */
    override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) {
        val text = AppTexts(this)
        try {
            val state = request.clientState ?: return callback.onSuccess()
            val kind = state.getString(STATE_KIND)?.let(LoginKind::of) ?: return callback.onSuccess()
            fun field(key: String) = BundleCompat.getParcelable(state, key, AutofillId::class.java)
            val passwordId = field(STATE_PASSWORD) ?: return callback.onSuccess()
            val contexts = request.fillContexts
            val (page, structure) = contexts.asReversed().asSequence()
                .map { Screen.read(it.structure) to it.structure }
                .firstOrNull { (screen, _) -> passwordId in screen.ids } ?: return callback.onSuccess()
            val app = structure.activityComponent?.packageName ?: return callback.onSuccess()
            if (contexts.any { it.structure.activityComponent?.packageName != app }) return callback.onSuccess()
            val fingerprints = TrustedBrowsers.certificates(this, app).map(TrustedBrowsers::fingerprint)
            // Parola kutusunun belgesi (çerçevedeyse çerçevenin sitesi)
            val (webDomain, webScheme) = page.pageOf(passwordId)
            val trusted = webDomain != null && TrustedBrowsers.trust(this, app, fingerprints) == BrowserTrust.Trusted
            val target = SaveTarget.of(app, packageName, webDomain, webScheme, trusted, fingerprints)
                ?: return callback.onSuccess()
            val values = valuesOf(contexts)
            val login = PendingLogins.loginOf(
                kind,
                user = field(STATE_USERNAME)?.let(values::get),
                password = values[passwordId],
                current = field(STATE_CURRENT)?.let(values::get),
                target = target,
                title = (target as? SaveTarget.App)?.let { appLabel(it.packageName) },
            ) ?: return callback.onSuccess()
            val files = VaultFiles.of(this)
            val key = PendingLogins.saveKey(files.read(PendingLogins.SAVE_KEY)) ?: return callback.onFailure(text(R.string.autofill_save_failed))
            PendingLogins(files).add(SaveSeal.seal(login.toJson().toString().toByteArray(Charsets.UTF_8), key))
            callback.onSuccess()
        } catch (_: Exception) {
            callback.onFailure(text(R.string.autofill_save_failed))
        }
    }

    /** Kaydetme isteğindeki alanların değerleri (yapılar istek anındaki değerleri taşır; sonraki istek öncekini ezer). */
    private fun valuesOf(contexts: List<FillContext>): Map<AutofillId, String> {
        val values = HashMap<AutofillId, String>()
        fun visit(node: AssistStructure.ViewNode) {
            val id = node.autofillId
            val value = node.autofillValue
            if (id != null && value != null && value.isText) values[id] = value.textValue.toString()
            for (child in 0 until node.childCount) visit(node.getChildAt(child))
        }
        for (context in contexts) {
            val structure = context.structure
            for (window in 0 until structure.windowNodeCount) visit(structure.getWindowNodeAt(window).rootViewNode)
        }
        return values
    }

    /** Uygulamanın adı (yeni kaydın adı); okunamazsa null, kayıt paket adıyla görünür. */
    private fun appLabel(app: String): String? = runCatching {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(app, 0)).toString()
    }.getOrNull()

    companion object {
        // Kaydetme önerisinin istemci durumu (saveInfo, onSaveRequest): formun türü ve alanların kimlikleri. Site, uygulama ve
        // imza burada değil (inceleme bulgusu H12)
        private const val STATE_KIND = "kind"
        private const val STATE_USERNAME = "username"
        private const val STATE_PASSWORD = "password"
        private const val STATE_CURRENT = "current"
        private const val DUMP_TAG = "CodeyzerYapi"

        /** Alanın altındaki öneri: simge, başlık ve ikinci satır (site ya da kullanıcı adı). */
        fun suggestion(context: Context, title: String, detail: String?): RemoteViews =
            RemoteViews(context.packageName, R.layout.autofill_suggestion).apply {
                setTextViewText(R.id.suggestion_title, title)
                setTextViewText(R.id.suggestion_detail, detail.orEmpty())
                setViewVisibility(R.id.suggestion_detail, if (detail.isNullOrEmpty()) View.GONE else View.VISIBLE)
            }
    }
}

/**
 * Klavyenin öneri şeridindeki öneriler (Android 11+, klavye satır içi öneriyi destekliyorsa): simge, başlık ve ikinci
 * satır. Klavyenin sınırı dolarsa ya da biçimi desteklenmiyorsa öneri sadece açılır listede kalır.
 */
@RequiresApi(Build.VERSION_CODES.R)
private class KeyboardSuggestions(context: Context, private val request: InlineSuggestionsRequest) {
    // Öneriye uzun basınca kaynağı gösterilir: uygulamayı açar
    private val attribution = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    // Klavye simgeyi kendi yazı rengine boyar: uygulama simgesi (koyu karo) düz beyaz kare oluyordu, renkleri kalsın
    private val icon = Icon.createWithResource(context, R.mipmap.ic_launcher_round).setTintBlendMode(BlendMode.DST)
    private var count = 0
    val max: Int get() = request.maxSuggestionCount

    fun next(title: String, detail: String?): InlinePresentation? {
        val specs = request.inlinePresentationSpecs
        if (count >= request.maxSuggestionCount || specs.isEmpty()) return null
        val spec = specs[minOf(count, specs.size - 1)]
        count++
        if (UiVersions.INLINE_UI_VERSION_1 !in UiVersions.getVersions(spec.style)) return null
        val content = InlineSuggestionUi.newContentBuilder(attribution)
            .setTitle(title)
            .setStartIcon(icon)
            .setContentDescription(listOfNotNull(title, detail).joinToString(", "))
            .apply { if (!detail.isNullOrEmpty()) setSubtitle(detail) }
            .build()
        return InlinePresentation(content.slice, spec, false)
    }
}

/**
 * Ekrandaki metin alanları (görünme sırasıyla, formlarına ayrılmış: ScreenFields) ve alanların kimlikleri. Her alan kendi
 * belgesinin alan adını ve şemasını (http, https) taşır: tarayıcıda sayfanın, çerçevedeyse çerçevenin. Şemayı sistem
 * Android 9'dan beri bildirir; öncesinde bilinmez. Burası yalnız sistemin yapısını düz modele (ViewInfo) çevirir.
 */
class Screen(val fields: List<FormField>, val ids: List<AutofillId>) {
    /** Kimliği verilen alanın belgesinin alan adı ve şeması; alan yoksa ya da uygulamanın kendi alanıysa null. */
    fun pageOf(id: AutofillId): Pair<String?, String?> =
        fields.getOrNull(ids.indexOf(id))?.let { it.domain to it.scheme } ?: (null to null)

    companion object {
        fun read(structure: AssistStructure): Screen = of(views(structure))

        /** Alanlar ve kimlikleri, düz modelden (ScreenFields). */
        fun of(windows: List<ViewInfo>): Screen {
            val collected = ScreenFields.collect(windows)
            return Screen(collected.map { it.first }, collected.map { it.second as AutofillId })
        }

        /** Sistemin yapısı düz modele (ViewInfo) çevrilmiş, pencere başına. */
        fun views(structure: AssistStructure): List<ViewInfo> {
            fun info(node: AssistStructure.ViewNode): ViewInfo {
                val id = node.autofillId
                val html = node.htmlInfo?.attributes.orEmpty()
                    .filter { it.first != null && it.second != null }
                    .associate { it.first.lowercase() to it.second }
                val field = if (id != null && node.autofillType == View.AUTOFILL_TYPE_TEXT && node.isEnabled) {
                    FormField(
                        index = 0,
                        hints = node.autofillHints?.map { it.lowercase() }.orEmpty(),
                        inputType = node.inputType,
                        idEntry = node.idEntry,
                        hint = node.hint,
                        html = html,
                    )
                } else null
                return ViewInfo(
                    key = id,
                    field = field,
                    webDomain = node.webDomain?.takeIf { it.isNotBlank() },
                    webScheme = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) node.webScheme else null,
                    htmlTag = node.htmlInfo?.tag,
                    html = html,
                    visible = node.visibility == View.VISIBLE,
                    width = node.width,
                    height = node.height,
                    focused = node.isFocused,
                    children = (0 until node.childCount).map { info(node.getChildAt(it)) },
                )
            }
            return (0 until structure.windowNodeCount).map { info(structure.getWindowNodeAt(it).rootViewNode) }
        }
    }
}
