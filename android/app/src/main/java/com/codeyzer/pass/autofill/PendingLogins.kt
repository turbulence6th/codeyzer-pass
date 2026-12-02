package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.KeyFiles
import com.codeyzer.pass.vault.VaultCrypto
import org.json.JSONArray
import org.json.JSONObject
import java.net.IDN
import java.util.Base64
import java.util.regex.Matcher
import java.util.regex.Pattern

/** Yakalamanın türü, Chrome eklentisindeki gibi (çekirdekte PendingLoginKind): giriş, üyelik, parola değiştirme. */
enum class LoginKind(val value: String) {
    GIRIS("giris"),
    KAYIT("kayit"),
    DEGISTIR("degistir");

    companion object {
        fun of(value: String): LoginKind? = entries.firstOrNull { it.value == value }
    }
}

/**
 * Kaydedilen girişin yeri: imzası doğrulanan tarayıcıda sayfanın adresi (şema ve ASCII alan adı), değilse uygulama (paket
 * adı ve imza sertifikası özetleri). Doldurma isteğinde kaydetmenin önerilip önerilmeyeceğine, kaydetme isteğinde neyin
 * nereye kaydedileceğine aynı kuralla karar verilir; ikisinde de isteğin yapısından (AssistStructure) hesaplanır (inceleme
 * bulgusu H12): istemci durumu doğrulama sonucuyla birlikte doldurulan uygulamanın sürecinden geçer, o uygulama durumu
 * değiştirip başka bir site ya da uygulama adına kaydettirebilirdi.
 */
sealed interface SaveTarget {
    data class Site(val url: String) : SaveTarget
    data class App(val packageName: String, val certs: List<String>) : SaveTarget

    companion object {
        /**
         * packageName: yapının etkinlik bileşeninin paketi (sistem, uygulamanın bildirdiği bileşeni oturumun bileşeniyle
         * değiştirir; oturumun bileşenini de çağıranın kimliğiyle denetler); webDomain ve webScheme: uygulamanın bildirdiği
         * sayfa; trustedBrowser: imzası doğrulanan tarayıcı (TrustedBrowsers); certs: uygulamanın imza özetleri. Kaydedilmeyecekse
         * null: paket yok ya da geçersiz, Codeyzer Pass'in kendisi (ownPackage), sayfayı doğrulanmamış bir uygulama bildirdi
         * (adresini kendisi söylüyor), adres http(s) değil.
         */
        fun of(packageName: String?, ownPackage: String, webDomain: String?, webScheme: String?, trustedBrowser: Boolean, certs: Collection<String>): SaveTarget? {
            if (packageName == null || packageName == ownPackage || !AppLinks.isPackageName(packageName)) return null
            if (webDomain != null) return if (trustedBrowser) PendingLogins.originOf(webScheme, webDomain)?.let(::Site) else null
            return App(packageName, certs.filter(AppLinks::isFingerprint).distinct().sorted())
        }
    }
}

/**
 * Sistemin kaydetme penceresinde neyin kaydedileceği (inceleme bulgusu H11): ilk satır yerin adı ve kullanıcı adı
 * ("github.com · deniz", Chrome eklentisinin kaydetme önerisindeki gibi). Kullanıcı adını sistem pencere açılırken alanın
 * o anki değerinden yazar (CharSequenceTransformation: USERNAME ifadesi, substitution'la); kutu yoksa ya da boşsa satır
 * olduğu gibi kalır ("github.com · kullanıcı adı yok"). Parola gösterilmez.
 */
object SaveDescription {
    /** Baştaki ve sondaki boşluklar atılmış, en az bir karakterlik kullanıcı adı. */
    val USERNAME: Pattern = Pattern.compile("^\\s*(\\S.*?)\\s*$", Pattern.DOTALL)

    /** Kullanıcı adının yerine konduğu metin: yerin adı harfiyen ($ ve \ kaçışlı), ardından kullanıcı adı. */
    fun substitution(place: String): String = Matcher.quoteReplacement(place) + " · \$1"

    /** Yerin adı: sitede alan adı, uygulamada adı (okunamazsa paket adı). */
    fun place(target: SaveTarget, label: (String) -> String?): String = when (target) {
        is SaveTarget.Site -> VaultCrypto.hostOf(target.url) ?: target.url
        is SaveTarget.App -> label(target.packageName)?.takeIf { it.isNotBlank() } ?: target.packageName
    }
}

/**
 * Kaydedilecek giriş bilgisi, çekirdeğin okuduğu biçimde (src/app/savedLogins.ts › parsePendingLogin; ortak örnekler
 * test-verileri/otomatik-doldurma-kaydi/kayit.json). Site (url) yalnız imzası doğrulanan tarayıcıdan gelir; uygulamada
 * paket adı, imza özetleri ve adı. Boş alan yazılmaz; kullanıcı adı hep yazılır, boş olabilir.
 */
data class CapturedLogin(
    val kind: LoginKind,
    val user: String,
    val password: String,
    val current: String? = null,
    val url: String? = null,
    val app: String? = null,
    val appCerts: List<String> = emptyList(),
    val title: String? = null,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("kind", kind.value)
        url?.let { put("url", it) }
        app?.let { put("app", it) }
        if (appCerts.isNotEmpty()) put("appCerts", JSONArray(appCerts))
        title?.takeIf { it.isNotBlank() }?.let { put("title", it) }
        put("user", user)
        current?.takeIf { it.isNotEmpty() }?.let { put("current", it) }
        put("password", password)
    }
}

/**
 * Kaydedilmeyi bekleyen mühürlü kayıtlar (SaveSeal): servis ekler, çekirdek kasa açılınca açar, kayda yazar ve açtıklarını
 * siler (VaultApp.applyPendingLogins). Dosya { v: 1, items: [{ epk, ct, at }] }; aynı kutu ikinci kez eklenmez, sınır
 * aşılınca en eskisi düşer. Okuma ve yazma tek işte (KeyFiles.update); çekirdek karşılaştırarak yazar (KeyFiles.replace):
 * biri ötekinin yazdığını ezmez. Uygulamada: PendingLogins(VaultFiles.of(context)).
 */
class PendingLogins(private val files: KeyFiles) {
    fun add(box: JSONObject, at: Long = System.currentTimeMillis()) {
        val epk = box.optString("epk")
        val ct = box.optString("ct")
        if (epk.isEmpty() || ct.isEmpty()) return
        var added = false
        files.update(STORE_KEY) { raw ->
            val items = items(raw)
            if ((0 until items.length()).any { items.optJSONObject(it)?.optString("epk") == epk }) return@update null
            items.put(JSONObject().put("epk", epk).put("ct", ct).put("at", at))
            while (items.length() > LIMIT) items.remove(0)
            added = true
            JSONObject().put("v", 1).put("items", items).toString()
        }
        if (added) onAdded?.invoke()
    }

    private fun items(raw: String?): JSONArray {
        val store = raw?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return JSONArray()
        return if (store.optInt("v") == 1) store.optJSONArray("items") ?: JSONArray() else JSONArray()
    }

    companion object {
        /** Depo anahtarı (StorageService); çekirdekteki PENDING_LOGINS ile aynı. */
        const val STORE_KEY = "codeyzer.kaydedilecek"
        /** Mühürlenecek açık anahtarın dosyası; çekirdek kasa açılınca yazar (SAVE_KEY, saveKeyStore). */
        const val SAVE_KEY = "codeyzer.kaydetme-anahtari"
        const val LIMIT = 50

        /**
         * Uygulama açıksa haber (AutofillPlugin › loginsPending): kasa açıksa kayıt hemen yazılır. Giriş ekranı kapanınca
         * Android önceki uygulamayı öne getirir, "Kaydet" onun üstünde çıkar: öne gelişte kutu henüz boştu.
         */
        @Volatile
        var onAdded: (() -> Unit)? = null

        /** Bu cihazın ECDH açık anahtarı (base64url); dosya yoksa, başka sürümse ya da anahtar nokta değilse null: kaydetme önerilmez. */
        fun saveKey(raw: String?): String? {
            val file = raw?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return null
            if (file.optInt("v") != 1) return null
            val key = file.optString("ecdhPublicKey").ifEmpty { return null }
            return key.takeIf { runCatching { SaveSeal.publicKey(Base64.getUrlDecoder().decode(it)) }.isSuccess }
        }

        /**
         * Yakalanan değerlerden kaydedilecek giriş: parola boşsa null. Kullanıcı adı kırpılır, parola olduğu gibi kalır;
         * mevcut parola yalnız değiştirmede. Yer kaydetme isteğinin yapısından (SaveTarget.of); uygulamanın adı (title)
         * yalnız uygulamada yazılır.
         */
        fun loginOf(kind: LoginKind, user: String?, password: String?, current: String?, target: SaveTarget, title: String? = null): CapturedLogin? {
            if (password.isNullOrEmpty()) return null
            val app = target as? SaveTarget.App
            return CapturedLogin(
                kind = kind,
                user = user?.trim().orEmpty(),
                password = password,
                current = current?.takeIf { kind == LoginKind.DEGISTIR && it.isNotEmpty() },
                url = (target as? SaveTarget.Site)?.url,
                app = app?.packageName,
                appCerts = app?.certs.orEmpty(),
                title = if (app != null) title else null,
            )
        }

        /** Sayfanın adresi: şema (http, https; bilinmiyorsa https) ve ASCII alan adı; çekirdek yalnız bunu kabul eder. */
        fun originOf(scheme: String?, domain: String?): String? {
            val protocol = scheme?.lowercase() ?: "https"
            if (protocol != "https" && protocol != "http") return null
            val host = domain?.trim()?.trimEnd('.')?.takeIf { it.isNotEmpty() } ?: return null
            val ascii = runCatching { IDN.toASCII(host, IDN.ALLOW_UNASSIGNED).lowercase() }.getOrNull() ?: return null
            return "$protocol://$ascii"
        }
    }
}
