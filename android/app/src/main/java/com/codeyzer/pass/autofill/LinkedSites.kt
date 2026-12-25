package com.codeyzer.pass.autofill

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Kaydın sitesi sayfanınkiyle aynı (SAME) ya da bağlı listesinde (LINKED; öneride kaydın kendi sitesi gösterilir). */
enum class SiteMatch { SAME, LINKED }

/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15): aynı hesap sistemini paylaşan siteler, Apple'ın açık listesinden (MIT). Liste
 * pakettedir (assets/linked_sites.json; scripts/bagli-siteler.mjs yazar), indirilmez. Uygulamadaki src/app/linkedSites.ts'in
 * kuralı, aynı örneklerle (test-verileri/bagli-siteler/eslesme.json):
 * - shared: grubun her sitesinin hesabı öbürlerinde önerilir,
 * - oneWay: from'daki sitenin hesabı to'dakinde önerilir, tersi değil.
 * Adlar kayıt edilebilir alan adıdır (site: PublicSuffixList.site; sitenin her alt alanı uyar); başında "=" olan ad Apple'ın
 * yalnız o alt alanını yazdığı addır (=verify.salesforce.com): sayfada o alan ve alt alanları uyar, kayıtta kaydın alanı o
 * alan ya da alt alanı olmalı; sitenin geri kalanı (evilcorp.my.salesforce.com) uymaz. Aynı site her zaman aynıdır: liste
 * yalnız eşdeğerlik ekler, alt alan ve ortak sonek kuralları değişmez. Okunamayan liste boş sayılır: doldurma düşmez, yalnız
 * bağlı siteler önerilmez.
 */
class LinkedSites(json: String, private val site: (String) -> String) {
    /** Kaydın listedeki adı → önerilebileceği adlar. */
    private val reach: Map<String, Set<String>> =
        runCatching { pairs(JSONObject(json)) }.getOrDefault(emptyList()).groupBy({ it.first }, { it.second }).mapValues { it.value.toSet() }

    /** Kaydın alan adı (recordHost) sayfanınkine (pageHost) uyuyor mu; uymuyorsa null. */
    fun match(recordHost: String, pageHost: String): SiteMatch? {
        val record = place(recordHost) ?: return null
        val page = place(pageHost) ?: return null
        return when {
            record.first == page.first -> SiteMatch.SAME
            record.second.any { name -> reach[name]?.let { targets -> page.second.any(targets::contains) } == true } -> SiteMatch.LINKED
            else -> null
        }
    }

    /** Kaydın sitesi sayfanınkine bağlı (aynı değil). */
    fun linked(recordHost: String, pageHost: String): Boolean = match(recordHost, pageHost) == SiteMatch.LINKED

    /** Kaydın (alan adı) önerilebileceği bağlı alan adları, sıralı; kaydın kendi sitesindekiler hariç. */
    fun targets(recordHost: String): List<String> {
        val (own, names) = place(recordHost) ?: return emptyList()
        return names.flatMap { reach[it].orEmpty() }.map { it.removePrefix("=") }.distinct()
            .filter { it != own && !it.endsWith(".$own") }.sorted()
    }

    /**
     * Alanın sitesi ve listedeki adları: site ve siteden uzun her son eki "=" ile (giris.verify.salesforce.com →
     * salesforce.com, =verify.salesforce.com, =giris.verify.salesforce.com). Alan sitesiyle bitmiyorsa yalnız site.
     */
    private fun place(host: String): Pair<String, List<String>>? {
        val name = host.trim().lowercase().trimEnd('.').removePrefix("www.")
        if (name.isEmpty()) return null
        val own = site(name).ifEmpty { return null }
        val names = mutableListOf(own)
        var tail = name
        while (tail != own && tail.endsWith(".$own")) {
            names += "=$tail"
            tail = tail.substringAfter('.')
        }
        return own to names
    }

    companion object {
        private const val ASSET = "linked_sites.json"

        @Volatile
        private var loaded: LinkedSites? = null

        /** Bir kez okunur (40 KB), süreç boyunca bellekte kalır; yalnız sayfa bildirilince yüklenir. Site PublicSuffixList'le. */
        fun get(context: Context): LinkedSites = loaded ?: synchronized(this) {
            val app = context.applicationContext
            loaded ?: LinkedSites(runCatching { app.assets.open(ASSET).use { it.readBytes().decodeToString() } }.getOrDefault("{}")) {
                PublicSuffixList.get(app).site(it)
            }.also { loaded = it }
        }

        private fun pairs(root: JSONObject): List<Pair<String, String>> {
            val result = mutableListOf<Pair<String, String>>()
            val shared = root.optJSONArray("shared") ?: JSONArray()
            for (index in 0 until shared.length()) {
                val group = names(shared.optJSONArray(index))
                for (from in group) for (to in group) if (from != to) result += from to to
            }
            val oneWay = root.optJSONArray("oneWay") ?: JSONArray()
            for (index in 0 until oneWay.length()) {
                val link = oneWay.optJSONObject(index) ?: continue
                val to = names(link.optJSONArray("to"))
                for (from in names(link.optJSONArray("from"))) for (target in to) if (from != target) result += from to target
            }
            return result
        }

        private fun names(array: JSONArray?): List<String> =
            (0 until (array?.length() ?: 0)).mapNotNull { (array?.opt(it) as? String)?.lowercase()?.ifEmpty { null } }
    }
}
