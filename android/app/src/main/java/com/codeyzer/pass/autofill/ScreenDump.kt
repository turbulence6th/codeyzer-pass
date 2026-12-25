package com.codeyzer.pass.autofill

import org.json.JSONArray
import org.json.JSONObject

/**
 * Ekran yapısının değersiz kaydı (yalnız geliştirme derlemesinde, açıkça istenince: CodeyzerAutofillService.dump;
 * ANDROID_UYGULAMASI.md 14.2): gerçek uygulamaların ve tarayıcıların otomatik doldurmaya bildirdiği yapı, ayrıştırıcının
 * okuduğu nitelikleriyle. Kayıt düzenlenip test-verileri/otomatik-doldurma-formlari/ altına örnek olarak girer
 * (OtomatikDoldurmaFormlariTest aynı biçimi okur). Alanların değeri yoktur (ViewInfo değer taşımaz); sayfanın
 * niteliklerinden yalnız ayrıştırıcının okudukları yazılır (value gibi nitelikler yazılmaz); formun adresinin (action) yalnız
 * yolu yazılır, sorgusu ve yol parametresi (";jsessionid=…") oturum jetonu taşıyabilir (bankanın ve ansiklopedinin giriş
 * sayfası; ayrıştırıcı da yalnız yola bakar). Alanı olmayan dallar atılır.
 * Alanın anahtarı ("a0", "a1"...) beklenen sonucu yazarken alanı göstermek içindir.
 */
object ScreenDump {
    /** Ayrıştırıcının okuduğu nitelikler (LoginFormParser.fieldWords, type, autocomplete, inputmode, Chrome'un türleri; formda name, id, action). */
    private val ATTRIBUTES = setOf(
        "type", "name", "id", "autocomplete", "placeholder", "label", "inputmode", "ua-autofill-hints",
        "crowdsourcing-autofill-hints", "action",
    )

    fun json(app: String?, activity: String?, windows: List<ViewInfo>): JSONObject {
        var count = 0
        fun node(view: ViewInfo): JSONObject? {
            val field = view.field
            val key = if (field != null) "a${count++}" else null
            val children = view.children.mapNotNull(::node)
            if (field == null && children.isEmpty()) return null
            return JSONObject().apply {
                key?.let { put("anahtar", it) }
                view.webDomain?.let { put("webDomain", it) }
                view.webScheme?.let { put("webScheme", it) }
                view.htmlTag?.let { put("htmlTag", it) }
                attributes(view.html)?.let { put("html", it) }
                if (!view.visible) put("visible", false)
                view.width?.let { put("width", it) }
                view.height?.let { put("height", it) }
                if (view.focused) put("focused", true)
                field?.let { put("field", field(it)) }
                if (children.isNotEmpty()) put("children", JSONArray(children))
            }
        }
        return JSONObject().apply {
            app?.let { put("uygulama", it) }
            activity?.let { put("etkinlik", it) }
            put("pencereler", JSONArray(windows.map { node(it) ?: JSONObject() }))
        }
    }

    /**
     * Ayrıştırıcının sonucu, alanların anahtarlarıyla: doldurulacak kullanıcı adı ve parola, kaydetme ("giris a0 a1 null":
     * tür, kullanıcı adı, parola, mevcut parola), giriş formu olduğundan emin mi, formun alan adı. Örneklerin beklenen
     * sonucu aynı biçimdedir.
     */
    fun result(forms: ScreenForms): JSONObject {
        val key = { index: Int? -> index?.let { "a$it" } }
        return JSONObject().apply {
            put("kullaniciAdi", key(forms.login?.username) ?: JSONObject.NULL)
            put("parola", key(forms.login?.password) ?: JSONObject.NULL)
            put("kaydet", forms.save?.let { "${it.kind.value} ${key(it.username)} ${key(it.password)} ${key(it.current)}" } ?: JSONObject.NULL)
            put("emin", forms.confident)
            put("alanAdi", forms.domain ?: JSONObject.NULL)
        }
    }

    private fun field(field: FormField) = JSONObject().apply {
        if (field.hints.isNotEmpty()) put("hints", JSONArray(field.hints))
        if (field.inputType != 0) put("inputType", field.inputType)
        field.idEntry?.let { put("idEntry", it) }
        field.hint?.let { put("hint", it) }
    }

    private fun attributes(html: Map<String, String>): JSONObject? =
        html.filterKeys { it in ATTRIBUTES }
            .mapValues { (name, value) -> if (name == "action") value.substringBefore('?').substringBefore('#').substringBefore(';') else value }
            .takeIf { it.isNotEmpty() }?.let { JSONObject(it) }
}
