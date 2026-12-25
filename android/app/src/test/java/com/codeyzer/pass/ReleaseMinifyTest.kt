package com.codeyzer.pass

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Yayın derlemesi R8'den geçer (ANDROID_UYGULAMASI.md 14.4): Play 25 Aralık 2026'da "DEX kodu optimizasyonu eşiğin altında"
 * dedi; Şubat 2027'den karartma, optimizasyon ve küçültmenin her biri en az %25 olmalı (paketteki r8.json'dan okunur).
 * Oranları sessizce sıfırlayan yollar yasak: `minifyEnabled` kapalı, optimize etmeyen şablon (`proguard-android.txt`
 * `-dontoptimize` taşır), kendi kurallarımızda toptan `-dontobfuscate`, `-dontoptimize`, `-dontshrink`; `-ignorewarnings`
 * oranı değil eksik sınıfı gizler. Derleme dosyası düz metin olarak okunur (Gradle'ı çalıştırmadan; TEST_STRATEJISI.md 9.4).
 */
class ReleaseMinifyTest {
    private fun gradle() = File("build.gradle").readLines().joinToString("\n") { it.substringBefore("//") }

    /** `open` bir '{' karakterini gösterir; eşleşen '}'e kadar gövde. */
    private fun body(text: String, open: Int): String {
        var depth = 0
        for (i in open until text.length) {
            when (text[i]) {
                '{' -> depth++
                '}' -> if (--depth == 0) return text.substring(open + 1, i)
            }
        }
        error("dengesiz süslü parantez")
    }

    @Test
    fun `yayın derlemesi R8 ile küçültülür ve optimize edilir`() {
        val text = gradle()
        val buildTypes = text.indexOf("buildTypes {")
        assertTrue("buildTypes bloğu yok", buildTypes >= 0)
        val release = text.indexOf("release {", buildTypes)
        assertTrue("buildTypes içinde release bloğu yok", release >= 0)
        val block = body(text, text.indexOf('{', release))
        assertTrue("release'te R8 kapalı: Play'in DEX oranları %25'in altına düşer", Regex("""\bminifyEnabled\s*=?\s*true\b""").containsMatchIn(block))
        assertTrue("release'te kaynak küçültme kapalı", Regex("""\bshrinkResources\s*=?\s*true\b""").containsMatchIn(block))
        assertTrue("release proguard-android-optimize.txt kullanmıyor", block.contains("'proguard-android-optimize.txt'"))
    }

    /**
     * Karartılmış yığın izi ancak o derlemenin eşlemiyle okunur, Gradle her derlemede eşlemin üstüne yazar: her yayın çıktısı
     * eşlemi arşivler. Ad pg_map_id'den gelir (aynı kimlik DEX'te de var), yoksa sonraki deneme derlemesi sahadakini ezerdi.
     */
    @Test
    fun `yayın derlemesinin eşlemi arşivlenir`() {
        val text = gradle()
        assertTrue("eşlem okunmuyor (OBFUSCATION_MAPPING_FILE)", text.contains("SingleArtifact.OBFUSCATION_MAPPING_FILE"))
        assertTrue("arşiv klasörü release/mapping/ değil", text.contains("\"release/mapping/"))
        assertTrue("arşivin adı pg_map_id'den gelmiyor", text.contains("pg_map_id"))
        for (task in listOf("assembleRelease", "bundleRelease")) {
            assertTrue("$task eşlemi arşivlemiyor", text.contains("'$task'"))
        }
        assertTrue("arşiv görevi yayın çıktılarına bağlı değil", text.contains("finalizedBy(archive)"))
        // Arşiv açık depoya girmez: karartmayı geri alır
        val ignored = File("../.gitignore").readLines().map { it.trim() }
        assertTrue("app/release/ git dışı değil", "app/release/" in ignored)
    }

    @Test
    fun `kendi kurallarımız oranları sıfırlamaz ve eksik sınıfı gizlemez`() {
        val rules = File("proguard-rules.pro").readLines().joinToString("\n") { it.substringBefore("#") }
        for (flag in listOf("-dontobfuscate", "-dontoptimize", "-dontshrink", "-ignorewarnings")) {
            assertFalse("proguard-rules.pro $flag içeriyor", rules.contains(flag))
        }
    }
}
