package com.codeyzer.pass.vault

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/** Şifreli depoların dosyaları (uygulamada klasör noBackupFilesDir/kasa, VaultFiles). */
class KeyFilesTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val directory by lazy { File(folder.root, "kasa") }
    private val files by lazy { KeyFiles(directory) }

    @Test
    fun `değer anahtarın dosyasına yazılmalı, silinince okunmamalı`() {
        assertNull(files.read(KEY))
        files.write(KEY, "şifreli")
        assertEquals("şifreli", files.read(KEY))
        assertTrue(File(directory, "$KEY.depo").exists())
        files.remove(KEY)
        assertNull(files.read(KEY))
    }

    @Test(expected = IllegalArgumentException::class)
    fun `klasörün dışına çıkan anahtar reddedilmeli`() {
        files.write("..", "x")
    }

    @Test
    fun `karşılaştırarak yazma okunduğundan beri değişen dosyaya yazmamalı`() {
        assertTrue(files.replace(KEY, "bir", null))
        assertFalse(files.replace(KEY, "iki", null))
        assertFalse(files.replace(KEY, "iki", "başka"))
        assertEquals("bir", files.read(KEY))
        assertTrue(files.replace(KEY, "iki", "bir"))
        assertEquals("iki", files.read(KEY))
        // null: silinir
        assertTrue(files.replace(KEY, null, "iki"))
        assertNull(files.read(KEY))
        assertTrue(files.replace(KEY, null, null))
    }

    private companion object {
        const val KEY = "codeyzer.gelen"
    }

    @Test
    fun `sırların dosyaları kendi uzantısıyla yazılmalı (VaultSecrets, sirlar klasöründe sir uzantısı)`() {
        val secrets = KeyFiles(File(folder.root, "sirlar"), "sir")
        secrets.write("codeyzer.oneriler", "mühürlü")
        assertEquals(File(folder.root, "sirlar/codeyzer.oneriler.sir").path, secrets.path("codeyzer.oneriler"))
        assertEquals("mühürlü", File(secrets.path("codeyzer.oneriler")).readText())
        assertEquals("mühürlü", secrets.read("codeyzer.oneriler"))
    }

    @Test
    fun `aynı anahtara aynı anda yazan iş parçacıkları birbirinin yazmasını bozmamalı (inceleme bulgusu O13)`() {
        // Doldurma ekranı, eklenti ve arka plan işi aynı sırrı aynı anda yazabilir; geçici dosya ortak
        val values = (0 until 8).map { thread -> "deger-$thread-" + "x".repeat(64 * 1024) }
        val failures = java.util.concurrent.ConcurrentLinkedQueue<Throwable>()
        val start = java.util.concurrent.CountDownLatch(1)
        val threads = values.map { value ->
            Thread {
                start.await()
                repeat(25) { runCatching { files.write("ortak", value) }.onFailure(failures::add) }
            }.apply { start() }
        }
        start.countDown()
        threads.forEach { it.join() }
        assertEquals(emptyList<Throwable>(), failures.toList())
        assertTrue(files.read("ortak") in values)
        assertEquals(listOf("ortak.depo"), directory.list()!!.toList())
    }
}
