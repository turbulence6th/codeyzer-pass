package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Seçilen hesabın doldurulacak değerleri (23 Aralık 2026 incelemesi): kullanıcı adı olmayan kayıt (banka PIN'i)
 * kullanıcı adı alanına boş metin yazıp kullanıcının yazdığı TC numarasını siliyordu.
 */
class FillValuesTest {
    @Test
    fun `kullanıcı adı ve parola kendi alanlarına yazılmalı`() {
        assertEquals(listOf("u" to "deniz", "p" to "gizli"), FillValues.of("u", "p", "deniz", "gizli"))
        assertEquals(listOf("p" to "gizli"), FillValues.of(null, "p", "deniz", "gizli"))
        assertEquals(listOf("u" to "deniz"), FillValues.of("u", null, "deniz", "gizli"))
    }

    @Test
    fun `kullanıcı adı boş kayıtta kullanıcı adı alanına dokunulmamalı`() {
        assertEquals(listOf("p" to "1234"), FillValues.of("u", "p", "", "1234"))
        // Parola kutusu olmayan adımda doldurulacak bir şey yok: parola başka alana yazılmaz
        assertEquals(emptyList<Pair<String, String>>(), FillValues.of("u", null, "", "1234"))
    }

    @Test
    fun `parolası boş kayıtta parola alanına dokunulmamalı`() {
        // Yalnız doğrulama kodu (ya da geçiş anahtarı) olan kayıt: parola kutusuna boş metin yazılıp kullanıcının yazdığı
        // silinmemeli (24 Aralık 2026 incelemesi)
        assertEquals(listOf("u" to "deniz"), FillValues.of("u", "p", "deniz", ""))
        assertEquals(emptyList<Pair<String, String>>(), FillValues.of("u", "p", "", ""))
        assertEquals(emptyList<Pair<String, String>>(), FillValues.of(null, "p", "deniz", ""))
    }
}
