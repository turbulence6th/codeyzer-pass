package com.codeyzer.pass.autofill

import android.content.Context
import java.net.IDN

/**
 * Kayıt edilebilir alan adı, Public Suffix List'le (özel bölüm dahil): uygulamadaki siteOf'un (src/app/recordView.ts,
 * tldts) kuralı. accounts.github.com ile github.com aynı sitedir; herkesin alt alan adı aldığı ortak alanlarda (github.io,
 * vercel.app, blogspot.com) her alt alan ayrı sitedir: deniz.github.io'nun parolası kotu.github.io'da önerilmez.
 *
 * Liste (assets/public_suffixes.txt, scripts/android-listeleri.mjs yazar) punycode'a çevrilmiş, bayt sırasıyla dizilmiş
 * kurallardır, satır başına bir kural ("!www.ck" istisna, "*.ck" joker). Dosya ayrıştırılmaz: kural baytların üstünde ikili
 * aramayla bulunur. Doldurma isteği geldiğinde süreç çoğu zaman yeni açılmıştır; 14 bin satırı her açılışta çevirip
 * kümeye koymak öneriyi yarım saniye geciktiriyordu (Redmi Pad 2).
 */
class PublicSuffixList(private val rules: ByteArray) {
    /** Baştaki açıklama boş satırla biter, kurallar ondan sonradır. */
    private val start = headerEnd(rules)

    /** Sayfanın ya da kaydın sitesi: kayıt edilebilir alan adı; yoksa (IP, localhost, ortak sonekin kendisi) adın kendisi. */
    fun site(host: String): String {
        val name = normalize(host) ?: return host.lowercase()
        return registrableDomain(name) ?: name
    }

    /** Ortak sonek ve bir etiket daha ("giris.isbank.com.tr" → "isbank.com.tr"); IP adresi ya da kendisi ortak sonekse null. */
    fun registrableDomain(host: String): String? {
        val name = normalize(host) ?: return null
        if (IPV4.matches(name) || ':' in name) return null
        val labels = name.split('.')
        if (labels.any { it.isEmpty() }) return null
        val suffix = suffixLength(labels)
        if (labels.size <= suffix) return null
        return labels.takeLast(suffix + 1).joinToString(".")
    }

    /**
     * Herkese açık site mi (uygulamadaki publicSiteOf, tldts): kayıt edilebilir alan adı listedeki bir kurala dayanır. IP,
     * bu cihaz (localhost), listede olmayan uzantılar (nas.local, router.lan, tek etiketli ad) ve ortak sonekin kendisi
     * (github.io) değil.
     */
    fun isPublic(host: String): Boolean {
        val name = normalize(host) ?: return false
        if (IPV4.matches(name) || ':' in name) return false
        val labels = name.split('.')
        if (labels.any { it.isEmpty() }) return false
        val suffix = listedSuffix(labels) ?: return false
        return labels.size > suffix
    }

    /** Ortak sonekin etiket sayısı; listede kural yoksa son etiket ("*" kuralı). */
    private fun suffixLength(labels: List<String>): Int = listedSuffix(labels) ?: 1

    /**
     * Listedeki kuralın tuttuğu ortak sonekin etiket sayısı: istisna kuralı her şeyden önce gelir ve bir etiket kısalır
     * ("!www.ck"), sonra en uzun kural ("*.ck" her etiketi tutar); hiçbiri tutmazsa null.
     */
    private fun listedSuffix(labels: List<String>): Int? {
        val tails = labels.indices.map { labels.subList(it, labels.size).joinToString(".") }
        tails.forEachIndexed { index, tail -> if (listed("!$tail")) return labels.size - index - 1 }
        tails.forEachIndexed { index, tail ->
            val parent = tails.getOrNull(index + 1)
            if (listed(tail) || (parent != null && listed("*.$parent"))) return labels.size - index
        }
        return null
    }

    /** Kural listede mi: ortadaki satırın başı ve sonu bulunur, karşılaştırmaya göre yarısı atılır. */
    private fun listed(rule: String): Boolean {
        val key = rule.toByteArray(Charsets.US_ASCII)
        var low = start
        var high = rules.size
        while (low < high) {
            var lineStart = (low + high) / 2
            while (lineStart > low && rules[lineStart - 1] != NEWLINE) lineStart--
            var lineEnd = lineStart
            while (lineEnd < high && rules[lineEnd] != NEWLINE) lineEnd++
            val order = compare(key, lineStart, lineEnd)
            when {
                order < 0 -> high = lineStart
                order > 0 -> low = lineEnd + 1
                else -> return true
            }
        }
        return false
    }

    private fun compare(key: ByteArray, from: Int, to: Int): Int {
        for (index in 0 until minOf(key.size, to - from)) {
            val difference = (key[index].toInt() and 0xFF) - (rules[from + index].toInt() and 0xFF)
            if (difference != 0) return difference
        }
        return key.size - (to - from)
    }

    companion object {
        private const val ASSET = "public_suffixes.txt"
        private const val NEWLINE = '\n'.code.toByte()
        private val IPV4 = Regex("^\\d{1,3}(\\.\\d{1,3}){3}$")

        @Volatile
        private var loaded: PublicSuffixList? = null

        /** Bir kez okunur (150 KB), süreç boyunca bellekte kalır. */
        fun get(context: Context): PublicSuffixList = loaded ?: synchronized(this) {
            loaded ?: PublicSuffixList(context.assets.open(ASSET).use { it.readBytes() }).also { loaded = it }
        }

        private fun headerEnd(rules: ByteArray): Int {
            if (rules.isEmpty() || rules[0] != '/'.code.toByte()) return 0
            for (index in 1 until rules.size) if (rules[index] == NEWLINE && rules[index - 1] == NEWLINE) return index + 1
            return rules.size
        }

        private fun normalize(host: String): String? = ascii(host.trim().trimEnd('.').lowercase())?.takeIf { it.isNotEmpty() }

        /** Türkçe ya da başka yazıdaki adlar punycode'la karşılaştırılır (tarayıcı sayfanın adını öyle verir, liste de öyledir). */
        private fun ascii(name: String): String? = runCatching { IDN.toASCII(name, IDN.ALLOW_UNASSIGNED).lowercase() }.getOrNull()
    }
}
