package com.codeyzer.pass.autofill

import java.util.IdentityHashMap

/**
 * Sistemin verdiği yapıdaki bir görünüm (AssistStructure.ViewNode), sınansın diye düz model: Screen.read çevirir. key:
 * alanın kimliği (AutofillId), field: metin alanıysa ipuçları, türü ve adları (sırası ve formu ScreenFields'ta verilir),
 * htmlTag ve html: web sayfasındaki etiketi ve nitelikleri (Chrome ve Firefox formu "form" etiketli düğümle bildirir),
 * visible: görünümün kendisi görünür mü (View.VISIBLE).
 */
data class ViewInfo(
    val key: Any? = null,
    val field: FormField? = null,
    val webDomain: String? = null,
    val webScheme: String? = null,
    val htmlTag: String? = null,
    val html: Map<String, String> = emptyMap(),
    val visible: Boolean = true,
    val width: Int? = null,
    val height: Int? = null,
    val focused: Boolean = false,
    val children: List<ViewInfo> = emptyList(),
)

/**
 * Ekrandaki metin alanları görünme sırasıyla, formlarına ayrılmış (23 Aralık 2026 incelemesi: ekrandaki bütün parola
 * kutuları tek form sayılıyor, yan yana giriş ve üyelik formu üyelik sanılıyordu; sayfanın alan adı ilk düğümden alınıyor,
 * başka sitenin çerçevesindeki alana sayfanın hesapları önerilebiliyordu):
 * - Form: web sayfasında en yakın "form" düğümü, form dışındaki alanlarda pencere; ikisinde de alanın belgesinin alan
 *   adına ve şemasına göre ayrı (başka sitenin çerçevesindeki alanlar sayfanın formuna karışmaz). Yeni belge, alan adı ya
 *   da şeması üstündekinden farklı düğümde başlar: Chrome (FormData.fillViewStructure) ve GeckoView alan adını her düğüme
 *   yazar, her düğüm belge sayılınca her alan ayrı form oluyordu. Uygulamada üst kap form sayılmaz: Material'ın TextInputLayout'u her kutuyu
 *   ayrı kaba koyar, giriş ekranının iki kutusu ayrı forma düşerdi.
 * - Alan adı ve şema: alanın en yakın webDomain'li üst düğümünün (ya da kendisinin); çerçevedeki alan kendi belgesininkini alır.
 * - Görünürlük: alan ve bütün üst görünümleri görünürse. Web kutusu, web görünümünü taşıyan (alan adsız) üst
 *   görünümlerden birinin eni ve boyu kadarsa işaretlenir (fillsView): GeckoView (Firefox) display:none ya da boyutsuz
 *   kutuyu web görünümünün bütün boyutuyla bildirir, klavye açılıp görünüm kısalınca da eski boyutla (23 Aralık 2026,
 *   emülatörde Firefox 162: sosyal ağın gizli form kopyası, hesap sağlayıcısının hiddenPassword'ü, 0x0 tuzak kutusu); ama
 *   bazı sayfalarda (banka) görünür kutuları da öyle bildirir. Kararı formun öbür kutularına bakarak ayrıştırıcı verir.
 */
object ScreenFields {
    private val FORM_ATTRIBUTES = setOf("name", "id", "action")

    fun collect(windows: List<ViewInfo>): List<Pair<FormField, Any?>> {
        val result = mutableListOf<Pair<FormField, Any?>>()
        val scopes = IdentityHashMap<ViewInfo, MutableMap<Pair<String?, String?>, Int>>()
        var groupCount = 0
        fun groupOf(scope: ViewInfo, doc: ViewInfo?) =
            scopes.getOrPut(scope) { mutableMapOf() }.getOrPut(doc?.webDomain to doc?.webScheme) { groupCount++ }

        fun visit(node: ViewInfo, visible: Boolean, document: ViewInfo?, form: ViewInfo?, scope: ViewInfo, hosts: Set<Pair<Int, Int>>) {
            val shown = visible && node.visible
            // Yeni belge yalnız alan adı ya da şema değişince başlar: Chrome ve GeckoView alan adını her düğüme yazar
            val doc = if (!node.webDomain.isNullOrBlank() &&
                (node.webDomain != document?.webDomain || node.webScheme != document?.webScheme)
            ) node else document
            val isForm = node.htmlTag.equals("form", ignoreCase = true)
            // Yeni belge (çerçeve) üstteki belgenin formunun niteliklerini taşımaz
            val nearestForm = when {
                isForm -> node
                doc !== document -> null
                else -> form
            }
            // Form: en yakın form düğümü ya da pencere, içinde alan adı ve şemaya göre ayrılır (Chrome başka sitenin
            // çerçevesindeki alanları sayfanın formuna katar, her alana kendi alan adını yazar)
            val nearestScope = if (isForm) node else scope
            node.field?.let { field ->
                result += field.copy(
                    index = result.size,
                    visible = shown,
                    tag = node.htmlTag?.lowercase() ?: field.tag,
                    form = nearestForm?.html.orEmpty().filterKeys { it in FORM_ATTRIBUTES },
                    group = groupOf(nearestScope, doc),
                    focused = node.focused,
                    width = node.width,
                    height = node.height,
                    fillsView = !node.webDomain.isNullOrBlank() && node.width to node.height in hosts,
                    domain = doc?.webDomain,
                    scheme = doc?.webScheme,
                ) to node.key
            }
            // Web içeriğine girmeden önceki üst görünümlerin (web görünümü ve onu taşıyanlar) boyutları
            val outer = node.width?.takeIf { it > 0 }?.let { w -> node.height?.takeIf { it > 0 }?.let { w to it } }
            val nearestHosts = if (doc == null && outer != null) hosts + outer else hosts
            for (child in node.children) visit(child, shown, doc, nearestForm, nearestScope, nearestHosts)
        }
        for (window in windows) visit(window, true, null, null, window, emptySet())
        return result
    }
}
