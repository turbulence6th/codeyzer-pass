package com.codeyzer.pass.autofill

import android.animation.ObjectAnimator
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.service.autofill.Dataset
import android.text.Editable
import android.text.TextWatcher
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.codeyzer.pass.OwnScreens
import com.codeyzer.pass.R
import com.codeyzer.pass.dil.AppTexts
import com.codeyzer.pass.vault.VaultCredential
import com.codeyzer.pass.vault.VaultCrypto
import com.codeyzer.pass.vault.VaultEntry
import com.codeyzer.pass.vault.VaultFiles
import com.codeyzer.pass.vault.VaultSecrets
import com.codeyzer.pass.vault.VaultUnlock
import java.util.concurrent.Executors

/**
 * Otomatik doldurmanın kilit ve seçim ekranı. Pencere saydamdır, doldurulan uygulama arkada görünür kalır (Google'ın ve
 * Samsung'un parola yöneticileri gibi): önce sadece sistemin doğrulama penceresi (biyometri ya da cihaz kilidi) çıkar.
 * Alanın altındaki önerilerden seçilen hesap (Suggestions; site, uygulama ve imzası yeniden denetlenir, inceleme bulgusu
 * H12) ya da uyan tek hesap sormadan doldurulur. "Kasada ara"da ve birden çok hesap uyunca hesaplar alttan açılan panelde:
 * uyanlar üstte, başka bir uygulamanın bildirdiği sayfaya uyanlar öneri olarak ("doğrulanmadı"), diğerleri altta ve
 * aranabilir. Panelden seçilen hesap gerekirse onayla doldurulur
 * (Accounts.fillCheck; inceleme bulguları H4, H5): güvenilen tarayıcıda sayfanın sitesine uymayan hesap, imzasıyla bağlı
 * olmayan uygulama. O onayda hesabı uygulamaya bağlamak ayrı bir seçenektir (AppLinks); bir uygulamaya birden çok hesap
 * bağlanabilir, hepsi önerilir. İkinci kat tarayıcıda (TrustedBrowsers; inceleme bulgusu H22) ilk karşılaşmada kilit
 * açılmadan önce ne olduğu söylenir ve "Bu tarayıcıya güven" sunulur; güvenmek sonra doğrulanmamış tarayıcı onayında da
 * seçilebilir. Açık veri yalnızca ekran açıkken bellekte durur: listede kayıtların özeti (parolasız, VaultEntry), parola
 * yalnız doldurulan hesabınki, doldururken çözülür (VaultCrypto.credentialById).
 */
class AutofillActivity : AppCompatActivity() {
    companion object {
        const val EXTRA_APP = "uygulama"
        const val EXTRA_DOMAIN = "alan_adi"
        /** Alan adını imzası doğrulanan bir tarayıcı bildirdi (TrustedBrowsers). */
        const val EXTRA_TRUSTED = "alan_adi_guvenilir"
        /** Sayfa şifrelenmemiş (http, herkese açık site): https'te kaydedilen hesap ancak onayla doldurulur. */
        const val EXTRA_UNSECURED = "sifrelenmemis"
        /**
         * Alanın altındaki önerilerden seçilen hesap (Suggestions): kilit açılınca yeniden denetlenir (Accounts.fits), uyuyorsa
         * sormadan doldurulur. Her amaçta açıkça yazılır, "Kasada ara"da ve "Codeyzer Pass ile doldur"da boş (OfferChoice;
         * inceleme bulgusu H12).
         */
        const val EXTRA_RECORD = "kayit"
        /** "Kasada ara": uyan tek hesap olsa da liste açılır. Her amaçta açıkça yazılır (OfferChoice). */
        const val EXTRA_PICK = "hesap_sec"
        const val EXTRA_USERNAME = "kullanici_alani"
        const val EXTRA_PASSWORD = "parola_alani"
        private const val KEYS = "codeyzer.anahtarlar"
        private const val RECORDS = "codeyzer.kayitlar"
        /** Panel açıkken arkadaki uygulamanın karartması. */
        private const val SCRIM = 0x99000000.toInt()
        private const val SHEET_MS = 220L
    }

    private val io = Executors.newSingleThreadExecutor()
    private lateinit var app: String
    private var domain: String? = null
    private var trusted = false
    private var unsecured = false
    private var pick = false
    private lateinit var appLabel: String
    /** Uygulama her web adresini açan bir tarayıcı: hesap ona bağlanmaz (doğrulanmış da sayılmaz, Accounts.fillCheck). */
    private var browserLike = false
    /**
     * İkinci kat tarayıcı, kullanıcı henüz güvenmedi (inceleme bulgusu H22): güvenirse saklanacak paket adı ve imza özeti.
     * Ana iş parçacığında, kilit açılmadan önce yazılır (load io'da okur).
     */
    private var approval: BrowserApproval? = null
    /** Güvenilen tarayıcıdaki sayfanın sitesi (kayıt edilebilir alan adı): başka sitenin hesabı seçilince onayda yazılır. */
    private var pageSite: String? = null
    private var key: ByteArray? = null
    /** Listenin kurulduğu şifreli kayıtlar (codeyzer.kayitlar): seçilen hesabın parolası doldururken bundan çözülür. */
    private var records: String? = null
    private var links: Map<String, List<AppLink>> = emptyMap()
    /** Doldurmayı isteyen uygulamanın imza sertifikası özetleri (AppLinks.allows, inceleme bulgusu O11). */
    private var fingerprints: Set<String> = emptySet()
    private var accounts = AccountList(emptyList(), emptyList(), emptyList())
    private lateinit var root: View
    private lateinit var sheet: View
    private lateinit var search: EditText
    private lateinit var adapter: AccountAdapter
    /** Metinler uygulamanın dilinde (kullanıcının seçtiği, AGENTS.md 16). */
    private val text by lazy { AppTexts(this) }
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)
        app = intent.getStringExtra(EXTRA_APP) ?: return finish()
        domain = intent.getStringExtra(EXTRA_DOMAIN)
        trusted = intent.getBooleanExtra(EXTRA_TRUSTED, false)
        unsecured = intent.getBooleanExtra(EXTRA_UNSECURED, false)
        pick = intent.getBooleanExtra(EXTRA_PICK, false)
        // Son uygulamalar ekranında ve ekran görüntüsünde hesap listesi görünmesin
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.autofill_activity)
        appLabel = runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(app, 0)).toString() }.getOrDefault(app)
        root = findViewById(R.id.autofill_root)
        sheet = findViewById(R.id.autofill_sheet)
        search = findViewById(R.id.autofill_search)
        status = findViewById(R.id.autofill_status)
        search.hint = text(R.string.autofill_search)
        showSubtitle()
        // Panelin dışına dokununca vazgeçilir
        root.setOnClickListener { finish() }
        // Panel alttaki çubuğun (ve açıkken klavyenin) arkasına uzanır, içeriği üstünde kalır
        val sheetBottom = sheet.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            root.setPadding(bars.left, bars.top, bars.right, 0)
            sheet.setPadding(sheet.paddingLeft, sheet.paddingTop, sheet.paddingRight, sheetBottom + maxOf(bars.bottom, keyboard.bottom))
            WindowInsetsCompat.CONSUMED
        }
        adapter = AccountAdapter(LayoutInflater.from(this), text)
        findViewById<ListView>(R.id.autofill_list).apply {
            adapter = this@AutofillActivity.adapter
            setOnItemClickListener { _, _, position, _ -> this@AutofillActivity.adapter.accountAt(position)?.let(::choose) }
        }
        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(text: Editable?) = show(text?.toString().orEmpty())
        })
        // İkinci kat tarayıcı (inceleme bulgusu H22): imzası Google'ın listesinde ama kararlı olmayan ya da az bilinen bir
        // tarayıcı; kullanıcı güvenmedikçe doğrulanmamış uygulama sayılır. İlk karşılaşmada kilit açılmadan önce söylenir
        io.execute {
            val pending = if (trusted || domain == null) null else {
                val signed = TrustedBrowsers.certificates(this, app).map(TrustedBrowsers::fingerprint)
                (TrustedBrowsers.trust(this, app, signed) as? BrowserTrust.NeedsApproval)?.approval
            }
            val first = pending?.takeUnless { runCatching { BrowserApprovals.read(VaultFiles.of(this)).asked(it) }.getOrDefault(false) }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                approval = pending
                if (first != null) askTrust(first) else unlock()
            }
        }
    }

    /** Kasanın kilidini açtırır (biyometri ya da cihaz kilidi), sonra kayıtlar çözülür (load). */
    private fun unlock() {
        VaultUnlock.open(this, KEYS, text(R.string.autofill_unlock_reason), io) { result ->
            when (result) {
                is VaultUnlock.Result.Opened -> load(result.value)
                VaultUnlock.Result.Denied -> runOnUiThread { finish() }
                // Kullanıcıya yazılmış ileti yalnız anahtarların kaybolması; gerisi genel ileti (teknik ileti gösterilmez)
                is VaultUnlock.Result.Failed -> runOnUiThread {
                    showMessage(text(if (result.error is VaultSecrets.InvalidatedException) R.string.autofill_keys_invalidated else R.string.autofill_open_failed))
                }
            }
        }
    }

    /** Arama kutusu sistemin otomatik doldurmasına ve içerik yakalamasına gitmez (OwnScreens). */
    override fun getSystemService(name: String): Any? = if (OwnScreens.hidesService(this, name)) null else super.getSystemService(name)

    override fun onDestroy() {
        key?.fill(0)
        io.shutdownNow()
        super.onDestroy()
    }

    /** Doldurulan yer: tarayıcıda sayfanın sitesi, değilse uygulamanın adı. */
    private fun place(): String = (if (trusted) VaultCrypto.hostOf(domain) else null) ?: appLabel

    private fun showSubtitle() {
        findViewById<TextView>(R.id.autofill_subtitle).text = text(if (unsecured) R.string.autofill_for_unsecured else R.string.autofill_for, place())
    }

    /**
     * İkinci kat tarayıcıyla ilk karşılaşma, kilit açılmadan önce (inceleme bulgusu H22): tarayıcının adı, kararlı olmayan ya
     * da az bilinen bir tarayıcı olduğu, güvenilirse gösterdiği site adresine güvenileceği ve bunun riski, iznin nereden geri
     * alınacağı, paket adı ve yükleyen mağaza. Güvenli seçenek (Şimdi değil) öndedir: doğrulanmamış uygulama gibi sürer
     * (H4), bilgi bir daha gösterilmez, güvenmek o onayda da seçilebilir. Geri tuşu doldurmadan çıkar, bilgi yeniden gösterilir.
     */
    private fun askTrust(approval: BrowserApproval) {
        val message = listOf(
            text(R.string.autofill_browser_trust_about, appLabel),
            text(R.string.autofill_browser_trust_risk),
            text(R.string.autofill_browser_trust_revoke),
            text(R.string.autofill_app_source, app, installSource()),
        ).joinToString("\n\n")
        AlertDialog.Builder(this, R.style.AutofillDialog)
            .setTitle(text(R.string.autofill_browser_trust_title))
            .setMessage(message)
            .setPositiveButton(text(R.string.autofill_not_now)) { _, _ ->
                remember { it.ask(approval) }
                unlock()
            }
            .setNegativeButton(text(R.string.autofill_trust_browser)) { _, _ ->
                trustBrowser(approval)
                unlock()
            }
            .setOnCancelListener { finish() }
            .showSecure()
    }

    /** Kullanıcı bu tarayıcıya güvendi: bu istekte ve bundan sonra gösterdiği site adresine güvenilir. */
    private fun trustBrowser(approval: BrowserApproval) {
        remember { it.trust(approval) }
        this.approval = null
        trusted = true
        showSubtitle()
    }

    /** Karar io'da yazılır: kilit açma ve listenin kurulması da io'da, kararın ardından yürür. Yazılamazsa bu istek yine sürer. */
    private fun remember(change: (BrowserApprovals) -> BrowserApprovals) {
        io.execute { runCatching { BrowserApprovals.change(VaultFiles.of(this), change) } }
    }

    /**
     * io'da: kayıtlar ve bekleyen bağlantılar çözülür. Öneriden seçilen hesap belliyse yalnız o kayıt çözülür (inceleme bulgusu
     * O12): liste açılmaz, kasanın geri kalanı çözülmez. Seçilen hesap önce yeniden denetlenir (inceleme bulgusu H12;
     * Accounts.fits): site, uygulama ve imza bu isteğe uymuyorsa liste açılır, hesap orada gerekirse onayla doldurulur. Kayıt
     * silinmişse de liste açılır. Liste kayıtların özetlerinden kurulur, parola içermez (VaultCrypto.entries).
     */
    private fun load(keysJson: String?) {
        if (keysJson == null) return runOnUiThread { showMessage(text(R.string.autofill_no_vault)) }
        val record = intent.getStringExtra(EXTRA_RECORD)
        val loaded = runCatching {
            val vaultKey = VaultCrypto.localKey(keysJson)
            val stored = VaultFiles.read(this, RECORDS)
            val pending = AppLinks.read(vaultKey, VaultFiles.read(this, AppLinks.STORE_KEY))
            val signed = TrustedBrowsers.certificates(this, app).map(TrustedBrowsers::fingerprint).toSet()
            // Sonek listesi yalnız sayfa bildirildiyse yüklenir
            val site = { host: String -> PublicSuffixList.get(this).site(host) }
            val linked = { record: String, page: String -> LinkedSites.get(this).linked(record, page) }
            val chosen = record?.let { VaultCrypto.credentialById(vaultKey, stored, it) }
                ?.takeIf { Accounts.fits(it.entry, app, domain, trusted, pending, signed, site, linked) }
            if (chosen != null) return@runCatching Loaded(vaultKey, stored, pending, signed, AccountList(emptyList(), emptyList(), emptyList()), chosen, null)
            val all = VaultCrypto.entries(vaultKey, stored)
            val pageSite = if (trusted) VaultCrypto.hostOf(domain)?.let(site) else null
            Loaded(vaultKey, stored, pending, signed, Accounts.list(all, app, domain, trusted, pending, signed, site, linked), null, pageSite)
        }
        // Listedeki ikinci kat uygulama Google'a göre tarayıcıdır: güvenilmedikçe ona da hesap bağlanmaz
        val browser = !trusted && (approval != null || TrustedBrowsers.handlesWeb(this, app))
        runOnUiThread {
            loaded.onSuccess { result ->
                key = result.key
                records = result.records
                links = result.links
                fingerprints = result.fingerprints
                accounts = result.accounts
                browserLike = browser
                pageSite = result.pageSite
                // Öneriden seçilen hesap (silinmişse liste); "Kasada ara"da liste her zaman açılır. Şifrelenmemiş sayfada
                // https'te kaydedilen hesap önce onay ister (öneriler onları zaten göstermez; eski depo olabilir)
                result.chosen?.let { chosen ->
                    if (!Accounts.needsConfirm(chosen.entry, unsecured)) return@onSuccess complete(chosen)
                    return@onSuccess confirmUnsecured(onCancel = ::finish) { complete(chosen) }
                }
                Accounts.autoFill(result.accounts, pick, unsecured)?.let { return@onSuccess fill(it) }
                show("")
                reveal()
            }.onFailure { showMessage(text(R.string.autofill_read_failed)) }
        }
    }

    private fun show(query: String) {
        if (key == null) return
        val (matched, suggested, others, linked) = accounts
        adapter.rows = if (query.isNotBlank()) {
            Accounts.search(matched + linked + suggested + others, query).map { Row.Account(it, linked = it in linked) }
        } else {
            buildList {
                // Bağlı sitelerin hesapları (CHROME_EKLENTISI.md 6.15) sitenin hesaplarının altında, kendi siteleriyle
                if (matched.isNotEmpty() || linked.isNotEmpty()) {
                    add(Row.Header(text(R.string.autofill_for, place())))
                    addAll(matched.map { Row.Account(it) })
                    addAll(linked.map { Row.Account(it, linked = true) })
                }
                if (suggested.isNotEmpty()) {
                    add(Row.Header(text(R.string.autofill_for_page, VaultCrypto.hostOf(domain).orEmpty())))
                    addAll(suggested.map { Row.Account(it) })
                }
                if (others.isNotEmpty()) {
                    add(Row.Header(text(if (matched.isEmpty() && linked.isEmpty() && suggested.isEmpty()) R.string.autofill_vault_accounts else R.string.autofill_other_accounts)))
                    addAll(others.map { Row.Account(it) })
                }
            }
        }
        if (adapter.rows.isEmpty()) setStatus(text(if (query.isBlank()) R.string.autofill_no_accounts else R.string.autofill_no_results)) else status.visibility = View.GONE
    }

    /** Hata ya da kasa yok: panelde sadece ileti. */
    private fun showMessage(text: String) {
        search.visibility = View.GONE
        adapter.rows = emptyList()
        setStatus(text)
        reveal()
    }

    private fun setStatus(text: String) {
        status.text = text
        status.visibility = View.VISIBLE
    }

    /** Paneli alttan açar, arkadaki uygulamayı karartır (bir kez). */
    private fun reveal() {
        if (sheet.visibility == View.VISIBLE) return
        sheet.visibility = View.VISIBLE
        // Yüksekliği içerik yerleşince belli olur: ilk çizimden hemen önce aşağı itilip yukarı kaydırılır
        sheet.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                sheet.viewTreeObserver.removeOnPreDrawListener(this)
                sheet.translationY = sheet.height.toFloat()
                sheet.animate().translationY(0f).setDuration(SHEET_MS).setInterpolator(DecelerateInterpolator()).start()
                return true
            }
        })
        ObjectAnimator.ofArgb(root, "backgroundColor", Color.TRANSPARENT, SCRIM).setDuration(SHEET_MS).start()
    }

    /**
     * Şifrelenmemiş sayfa: ağı dinleyen biri sayfaya yazılan parolayı okuyabilir (Chrome eklentisindeki uyarı). Güvenli
     * seçenek (Vazgeç) öndedir.
     */
    /**
     * Onay pencereleri de korumalı (inceleme bulgusu H21): pencere etkinliğin FLAG_SECURE'unu almaz, kendi penceresidir.
     * Güven sorusu ve "doğrulanmamış" penceresi ekran görüntüsünde görünüyordu (30 Kasım 2026). Bayrak gösterilmeden önce
     * konur: ilk kare de korumalı.
     */
    private fun AlertDialog.Builder.showSecure(): AlertDialog = create().apply {
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        show()
    }

    private fun confirmUnsecured(onCancel: () -> Unit, proceed: () -> Unit) {
        AlertDialog.Builder(this, R.style.AutofillDialog)
            .setTitle(text(R.string.autofill_unsecured_title))
            .setMessage(text(R.string.autofill_unsecured_message))
            .setPositiveButton(text(R.string.autofill_cancel)) { _, _ -> onCancel() }
            .setNegativeButton(text(R.string.autofill_fill_anyway)) { _, _ -> proceed() }
            .setOnCancelListener { onCancel() }
            .showSecure()
    }

    /**
     * Panelden seçilen hesap: gerekirse önce onay (Accounts.fillCheck; inceleme bulguları H4, H5). Şifrelenmemiş sayfada
     * https'te kaydedilen hesap da onay ister; hesap başka sitenin de ise iki uyarı tek pencerede.
     */
    private fun choose(account: VaultEntry) {
        val linked = AppLinks.allows(account.apps, account.appCerts, links[account.id].orEmpty(), app, fingerprints)
        // Güvenilen tarayıcıda sayfanın sitesi; uygulamada kendisinin bildirdiği sayfa (doğrulanmadı)
        val page = if (trusted) pageSite else VaultCrypto.hostOf(domain)
        val unsafe = Accounts.needsConfirm(account, unsecured)
        when (val check = Accounts.fillCheck(account, accounts, trusted, page, linked, linkable = AppLinks.isPackageName(app) && !browserLike)) {
            is FillCheck.OtherSite -> confirmOtherSite(account, check.site, unsafe)
            is FillCheck.Unverified -> if (unsafe) confirmUnsecured(onCancel = {}) { confirmUnverified(account, check) } else confirmUnverified(account, check)
            null -> if (unsafe) confirmUnsecured(onCancel = {}) { fill(account) } else fill(account)
        }
    }

    /**
     * Güvenilen tarayıcıda sayfanın sitesine uymayan hesap (inceleme bulgusu H5): sayfa o sitenin taklidi olabilir. Chrome
     * eklentisinin kuralı ve metni (src/ui/fillNotice.ts); güvenli seçenek (Vazgeç) öndedir.
     */
    private fun confirmOtherSite(account: VaultEntry, site: String, unsecuredToo: Boolean) {
        val message = listOfNotNull(
            text(R.string.autofill_other_site_message, text.title(account.title)),
            if (unsecuredToo) text(R.string.autofill_other_site_unsecured) else null,
        ).joinToString(" ")
        AlertDialog.Builder(this, R.style.AutofillDialog)
            .setTitle(text(R.string.autofill_other_site_title, site))
            .setMessage(message)
            .setPositiveButton(text(R.string.autofill_cancel)) { _, _ -> }
            .setNegativeButton(text(R.string.autofill_fill_anyway)) { _, _ -> fill(account) }
            .showSecure()
    }

    /**
     * Hesap bu uygulamaya imzasıyla bağlı değil (inceleme bulgusu H4): uygulama doldurulanı okuyabilir; sayfa bildirdiyse
     * adresini kendisi söylüyor. Paket adı ve yükleyen mağaza yazılır, Vazgeç öndedir. Bağlamak ayrı ve açık bir seçenek:
     * bundan sonra bu uygulamada doğrudan önerilir, kasanın kilidi açılınca diğer cihazlara da gider (AppLinks). Başka
     * uygulamalara bağlı hesabın bağlantıları kalır (inceleme bulgusu O4); bu adla bağlı ama imzası tutmuyorsa aynı adla
     * yüklenmiş başka bir uygulama olabilir (inceleme bulgusu O11). İkinci kat tarayıcıda (inceleme bulgusu H22) bağlamak
     * yerine "Bu tarayıcıya güven" sunulur, riski ve iznin nereden geri alınacağıyla.
     */
    private fun confirmUnverified(account: VaultEntry, check: FillCheck.Unverified) {
        val title = text.title(account.title)
        val others = (account.apps + links[account.id].orEmpty().map(AppLink::packageName)).distinct()
        val pending = approval
        val message = listOfNotNull(
            if (app in others) text(R.string.autofill_link_signature_warning) else null,
            if (check.page != null) text(R.string.autofill_unverified_page_message, appLabel, check.page) else text(R.string.autofill_unverified_app_message, title, appLabel),
            if (pending != null) text(R.string.autofill_browser_trust_risk) else null,
            if (pending != null) text(R.string.autofill_browser_trust_revoke) else null,
            text(R.string.autofill_app_source, app, installSource()),
            if (check.canLink) text(if (others.isEmpty()) R.string.autofill_link_message else R.string.autofill_link_message_also, title, appLabel) else null,
        ).joinToString("\n\n")
        val dialog = AlertDialog.Builder(this, R.style.AutofillDialog)
            .setTitle(text(if (check.page != null) R.string.autofill_unverified_page_title else R.string.autofill_unverified_app_title))
            .setMessage(message)
            .setPositiveButton(text(R.string.autofill_cancel)) { _, _ -> }
            .setNegativeButton(text(R.string.autofill_fill_once)) { _, _ -> fill(account) }
        when {
            pending != null -> dialog.setNeutralButton(text(R.string.autofill_trust_browser)) { _, _ -> trustAndChoose(account, pending) }
            check.canLink -> dialog.setNeutralButton(text(R.string.autofill_link_and_fill)) { _, _ -> link(account) }
        }
        dialog.showSecure()
    }

    /**
     * Doğrulanmamış tarayıcı onayında "Bu tarayıcıya güven" (inceleme bulgusu H22): liste güvenilen tarayıcıdaki gibi
     * yeniden kurulur (sayfanın sitesine uyanlar üstte) ve seçilen hesap o kuralla yeniden denetlenir: sitenin hesabıysa
     * doldurulur, değilse başka sitenin hesabı uyarısı gelir (H5).
     */
    private fun trustAndChoose(account: VaultEntry, approval: BrowserApproval) {
        trustBrowser(approval)
        val all = accounts.let { it.matched + it.linked + it.suggested + it.others }
        val pending = links
        val signed = fingerprints
        io.execute {
            val site = { host: String -> PublicSuffixList.get(this).site(host) }
            val list = Accounts.list(all, app, domain, true, pending, signed, site) { record, page -> LinkedSites.get(this).linked(record, page) }
            val page = VaultCrypto.hostOf(domain)?.let(site)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                accounts = list
                pageSite = page
                show(search.text?.toString().orEmpty())
                choose(account)
            }
        }
    }

    /** Uygulamayı yükleyen mağaza (sistemin verdiği adıyla; görünmüyorsa bilinen mağazanın adı); yoksa mağaza dışından. */
    private fun installSource(): String {
        val installer = runCatching {
            if (Build.VERSION.SDK_INT >= 30) packageManager.getInstallSourceInfo(app).installingPackageName
            else @Suppress("DEPRECATION") packageManager.getInstallerPackageName(app)
        }.getOrNull() ?: return text(R.string.autofill_installed_outside_store)
        val label = runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(installer, 0)).toString() }.getOrNull()
        return text(R.string.autofill_installed_from, label ?: Stores.name(installer) ?: installer)
    }

    private fun link(account: VaultEntry) {
        val vaultKey = key ?: return fill(account)
        io.execute {
            // Bağlanamasa da doldurulur: bağlantı sadece bir dahaki sefere içindir. Önerilere de eklenir: bir dahaki sefere
            // kilit açılmadan alanın altında görünsün
            // İmza özetleriyle: başka cihazda aynı adla yüklenmiş başka bir uygulama hesabı almaz (inceleme bulgusu O11)
            runCatching { VaultFiles.update(this, AppLinks.STORE_KEY) { stored -> AppLinks.add(vaultKey, stored, account.id, app, fingerprints) } }
            runCatching { Suggestions.link(this, account, account.host?.let { PublicSuffixList.get(this).site(it) }, app, fingerprints) }
            runOnUiThread { fill(account) }
        }
    }

    /**
     * Listeden seçilen hesap: parolası ancak şimdi, yalnız bu kayıttan çözülür (io'da). Tam içeriği okunamıyorsa (özeti
     * sağlam, içeriği bozuk ya da kurcalanmış kayıt) doldurulmaz, panelde ileti çıkar.
     */
    private fun fill(account: VaultEntry) {
        val vaultKey = key ?: return
        val stored = records
        io.execute {
            val credential = runCatching { VaultCrypto.credentialById(vaultKey, stored, account.id) }.getOrNull()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (credential == null) showMessage(text(R.string.autofill_account_unreadable)) else complete(credential)
            }
        }
    }

    /**
     * Sisteme doldurulacak değerleri verir (FillValues: kullanıcı adı boş kayıtta kullanıcı adı alanına dokunulmaz); öneride
     * (sunumda) site ve kullanıcı adı yazılır, parola yazılmaz. Doldurulacak değer yoksa (parola kutusu olmayan adımda
     * kullanıcı adı boş kayıt) sonuç verilmez.
     */
    private fun complete(credential: VaultCredential) {
        val account = credential.entry
        val values = FillValues.of(autofillId(EXTRA_USERNAME), autofillId(EXTRA_PASSWORD), account.username, credential.password)
        if (values.isEmpty()) return finish()
        val presentation = CodeyzerAutofillService.suggestion(this, account.title, account.username.ifEmpty { null })
        @Suppress("DEPRECATION")
        val dataset = Dataset.Builder(presentation).apply {
            for ((id, value) in values) setValue(id, AutofillValue.forText(value))
        }.build()
        setResult(RESULT_OK, Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset))
        finish()
    }

    private fun autofillId(name: String): AutofillId? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(name, AutofillId::class.java)
        else @Suppress("DEPRECATION") intent.getParcelableExtra(name)

    private class Loaded(
        val key: ByteArray, val records: String?, val links: Map<String, List<AppLink>>, val fingerprints: Set<String>, val accounts: AccountList,
        val chosen: VaultCredential?,
        val pageSite: String?,
    )

    private sealed interface Row {
        class Header(val title: String) : Row
        /** linked: bağlı sitenin hesabı (6.15), ikinci satırda kaydın kendi alan adı. */
        class Account(val account: VaultEntry, val linked: Boolean = false) : Row
    }

    private class AccountAdapter(private val inflater: LayoutInflater, private val text: AppTexts) : BaseAdapter() {
        var rows: List<Row> = emptyList()
            set(value) {
                field = value
                notifyDataSetChanged()
            }

        fun accountAt(position: Int): VaultEntry? = (rows.getOrNull(position) as? Row.Account)?.account

        override fun getCount() = rows.size
        override fun getItem(position: Int) = rows[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getViewTypeCount() = 2
        override fun getItemViewType(position: Int) = if (rows[position] is Row.Header) 0 else 1
        override fun isEnabled(position: Int) = rows[position] is Row.Account

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View = when (val row = rows[position]) {
            is Row.Header -> (convertView ?: inflater.inflate(R.layout.autofill_header, parent, false)).apply {
                findViewById<TextView>(R.id.header_title).text = row.title
            }
            is Row.Account -> (convertView ?: inflater.inflate(R.layout.autofill_row, parent, false)).apply {
                val account = row.account
                val title = text.title(account.title)
                findViewById<TextView>(R.id.row_avatar).text = title.firstOrNull()?.uppercase() ?: "?"
                findViewById<TextView>(R.id.row_title).text = title
                val detail = account.username.ifEmpty { account.host ?: text(R.string.autofill_no_username) }
                findViewById<TextView>(R.id.row_detail).text =
                    if (row.linked && account.username.isNotEmpty() && account.host != null) "$detail · ${account.host}" else detail
            }
        }
    }
}

/**
 * Alttan açılan panel: tablette ortada en çok 560 dp genişlik, yükseklik en çok pencerenin %85'i; hesap azsa kısa kalır
 * (liste içeriği kadar uzar).
 */
class SheetLayout(context: Context, attrs: AttributeSet?) : LinearLayout(context, attrs) {
    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val maxWidth = (560 * resources.displayMetrics.density).toInt()
        val width = MeasureSpec.makeMeasureSpec(minOf(MeasureSpec.getSize(widthMeasureSpec), maxWidth), MeasureSpec.EXACTLY)
        val height = MeasureSpec.makeMeasureSpec((MeasureSpec.getSize(heightMeasureSpec) * 0.85f).toInt(), MeasureSpec.AT_MOST)
        super.onMeasure(width, height)
    }
}
