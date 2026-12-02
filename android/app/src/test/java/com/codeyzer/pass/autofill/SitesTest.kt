package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Uygulamadaki listenin kendisiyle (assets/public_suffixes.txt); beklenenler JS'teki siteOf'un (tldts) sonuçları. */
class SitesTest {
    companion object {
        val file = File("src/main/assets/public_suffixes.txt")
        val list: PublicSuffixList by lazy { PublicSuffixList(file.readBytes()) }
    }

    @Test
    fun `listedeki her kural ikili aramayla bulunmalı`() {
        // Baştaki açıklama boş satırla biter; arama sıralamaya dayanır, sırası bozuk kural bulunamazdı
        val rules = file.readLines().dropWhile { it.isNotEmpty() }.drop(1)
        assertTrue(rules.size > 10_000)
        for (rule in rules) when {
            rule.startsWith("!") -> assertEquals(rule, rule.drop(1), list.registrableDomain(rule.drop(1)))
            rule.startsWith("*.") -> assertNull(rule, list.registrableDomain("codeyzer-deneme." + rule.drop(2)))
            else -> assertNull(rule, list.registrableDomain(rule))
        }
    }

    @Test
    fun `IP, bu cihaz ve yerel ağdaki adlar herkese açık site sayılmamalı (uygulamadaki publicSiteOf)`() {
        for (host in listOf("github.com", "Gist.GitHub.com.", "deniz.github.io", "giris.isbank.com.tr", "www.ck", "fritz.box")) {
            assertTrue(host, list.isPublic(host))
        }
        // tldts'in sonuçları: listede olmayan uzantılar, ortak sonekin kendisi, IP ve bu cihaz
        for (host in listOf("192.168.1.1", "::1", "[::1]", "localhost", "deneme.localhost", "nas.local", "router.lan", "modem.ev", "router", "github.io", "x.ck", "x.internal", "")) {
            assertFalse(host, list.isPublic(host))
        }
    }

    @Test
    fun `alt alan adları aynı site, ülke uzantıları kayıt edilebilir alan adına dahil olmalı`() {
        assertEquals("github.com", list.site("gist.github.com"))
        assertEquals("github.com", list.site("GitHub.com."))
        assertEquals("isbank.com.tr", list.site("giris.isbank.com.tr"))
        assertEquals("bbc.co.uk", list.site("www.bbc.co.uk"))
        assertEquals("zoom.us", list.site("us04web.zoom.us"))
    }

    @Test
    fun `herkesin alt alan adı aldığı ortak alanlarda her alt alan ayrı site olmalı`() {
        assertEquals("deniz.github.io", list.site("deniz.github.io"))
        assertEquals("kotu.github.io", list.site("a.kotu.github.io"))
        assertEquals("proje.vercel.app", list.site("proje.vercel.app"))
        assertEquals("blog.blogspot.com", list.site("blog.blogspot.com"))
        // Ortak sonekin kendisi kayıt edilebilir değil: site adın kendisidir (JS: getDomain null, siteOf host)
        assertNull(list.registrableDomain("github.io"))
        assertEquals("github.io", list.site("github.io"))
    }

    @Test
    fun `joker ve istisna kuralları listedeki gibi işlemeli`() {
        // *.ck: her ikinci düzey ortak sonektir; !www.ck istisnadır
        assertEquals("a.b.ck", list.site("a.b.ck"))
        assertEquals("www.ck", list.site("www.ck"))
        assertEquals("www.ck", list.site("x.www.ck"))
    }

    @Test
    fun `IP adresi, tek etiketli ad ve punycode`() {
        assertEquals("192.168.1.1", list.site("192.168.1.1"))
        assertNull(list.registrableDomain("192.168.1.1"))
        assertEquals("localhost", list.site("localhost"))
        // Tarayıcı sayfanın adını punycode verir; kayıtta Türkçe yazılmış olabilir
        assertEquals("xn--rnek-4qa.com.tr", list.site("giris.örnek.com.tr"))
        assertEquals(list.site("xn--rnek-4qa.com.tr"), list.site("örnek.com.tr"))
    }
}
