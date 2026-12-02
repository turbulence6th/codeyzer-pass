package com.codeyzer.pass.dil

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import com.codeyzer.pass.R
import com.codeyzer.pass.vault.VaultCrypto
import com.codeyzer.pass.vault.VaultFiles
import org.json.JSONObject
import java.util.Locale

/**
 * Uygulamanın dili (AGENTS.md 16), WebView dışındaki ekranlar için (otomatik doldurma): kullanıcının seçtiği dil (Ayarlar ›
 * Genel › Dil; cihaza özel ayar "language": system, tr, en) ya da uygulamanın sistemdeki dili; uygulamanın dili değilse
 * İngilizce. Arayüzdeki resolveLocale'in (src/i18n) ve iPhone'daki Loc.resolve'un eşi.
 */
object AppLanguage {
    val LOCALES = listOf("tr", "en")

    /** Cihaza özel ayarlar (src/app/settings.ts); arka plan işi de buradan okur (PostaFetcher). */
    private const val SETTINGS = "codeyzer.ayarlar"

    /** Seçilen dil ("tr", "en") olduğu gibi; "system", boş ya da tanınmayan değer sistemin dili. */
    fun resolve(setting: String?, systemLanguage: String): String {
        if (setting != null && setting in LOCALES) return setting
        val language = systemLanguage.lowercase(Locale.ROOT).substringBefore('-').substringBefore('_')
        return if (language in LOCALES) language else "en"
    }

    /** Ayarların JSON'undaki dil; okunamazsa null (sistemin dili). */
    fun languageSetting(json: String?): String? =
        json?.let { runCatching { JSONObject(it).optString("language").ifEmpty { null } }.getOrNull() }

    /**
     * Uygulamanın o anki dili ("tr", "en"). "Sistemin dili" uygulamanınkidir: Android 13'te uygulamaya ayrı dil seçilebilir
     * (locales_config), WebView'daki arayüz de onu görür.
     */
    fun current(context: Context): String =
        resolve(languageSetting(runCatching { VaultFiles.read(context, SETTINGS) }.getOrNull()), context.resources.configuration.locales[0].language)

    /** Uygulamanın dilindeki kaynaklar (current). */
    fun resources(context: Context): Resources {
        val language = current(context)
        if (context.resources.configuration.locales[0].language == language) return context.resources
        val configuration = Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(language)) }
        return context.createConfigurationContext(configuration).resources
    }
}

/** Ekranın metinleri uygulamanın dilinde (values İngilizce, values-tr Türkçe). */
class AppTexts(context: Context) {
    private val resources = AppLanguage.resources(context)

    operator fun invoke(id: Int, vararg args: Any): String = resources.getString(id, *args)

    /** Kaydın listede görünen adı: adsız kayıt (VaultCrypto.UNTITLED) uygulamanın dilinde. */
    fun title(title: String): String = if (title == VaultCrypto.UNTITLED) this(R.string.autofill_untitled) else title
}
