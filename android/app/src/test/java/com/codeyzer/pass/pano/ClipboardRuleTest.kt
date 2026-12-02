package com.codeyzer.pass.pano

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClipboardRuleTest {
    @Test
    fun `öndeyken yazılan hâlâ duruyorsa silinmeli, başka bir şey kopyalandıysa dokunulmamalı`() {
        assertTrue(ClipboardRule.shouldClear(foreground = true, current = "a1", written = "a1"))
        assertFalse(ClipboardRule.shouldClear(foreground = true, current = "b2", written = "a1"))
        // Pano boş ya da okunamadı: silmek zararsız
        assertTrue(ClipboardRule.shouldClear(foreground = true, current = null, written = "a1"))
    }

    @Test
    fun `arkadayken pano okunamaz, silinmeli (H6)`() {
        assertTrue(ClipboardRule.shouldClear(foreground = false, current = null, written = "a1"))
    }

    @Test
    fun `süreç yeniden başladıysa (yazılan bilinmiyor) silinmeli`() {
        assertTrue(ClipboardRule.shouldClear(foreground = true, current = "b2", written = null))
    }

    @Test
    fun `silme zamanı geldi mi, gecikmiş alarm da gelmiş sayılır`() {
        assertFalse(ClipboardRule.due(now = 999, deadline = 1000))
        assertTrue(ClipboardRule.due(now = 1000, deadline = 1000))
        assertTrue(ClipboardRule.due(now = 50_000, deadline = 1000))
        assertFalse(ClipboardRule.due(now = 50_000, deadline = null))
    }
}
