package com.codeyzer.pass.dil

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Uygulamanın dili (AGENTS.md 16): arayüzdeki resolveLocale'le (src/__tests__/i18n/katalog.test.ts) aynı kurallar. */
class AppLanguageTest {
    @Test
    fun `seçilen dil olduğu gibi`() {
        assertEquals("tr", AppLanguage.resolve("tr", "en-US"))
        assertEquals("en", AppLanguage.resolve("en", "tr"))
    }

    @Test
    fun `sistemin dili alt etiketinden, arayüzün dili değilse İngilizce`() {
        assertEquals("tr", AppLanguage.resolve("system", "tr"))
        assertEquals("tr", AppLanguage.resolve(null, "tr-TR"))
        assertEquals("tr", AppLanguage.resolve("system", "tr_TR"))
        assertEquals("tr", AppLanguage.resolve("system", "TR"))
        assertEquals("en", AppLanguage.resolve("system", "en-GB"))
        assertEquals("en", AppLanguage.resolve("system", "xx-XX"))
        assertEquals("en", AppLanguage.resolve("system", ""))
    }

    @Test
    fun `tanınmayan kayıtlı değer sistem sayılır`() {
        assertEquals("tr", AppLanguage.resolve("xx", "tr-TR"))
        assertEquals("en", AppLanguage.resolve("", "de-DE"))
    }

    @Test
    fun `dil ayarların JSONundan, okunamazsa null (sistem)`() {
        assertEquals("en", AppLanguage.languageSetting("""{"autoSync":true,"language":"en"}"""))
        assertEquals("system", AppLanguage.languageSetting("""{"language":"system"}"""))
        assertNull(AppLanguage.languageSetting("""{"autoSync":false}"""))
        assertNull(AppLanguage.languageSetting("bozuk"))
        assertNull(AppLanguage.languageSetting(null))
    }
}
