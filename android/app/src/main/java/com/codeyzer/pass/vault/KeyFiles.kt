package com.codeyzer.pass.vault

import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/**
 * Anahtar başına bir dosya, tek klasörde (uygulamada noBackupFilesDir/kasa: VaultFiles; sırlar noBackupFilesDir/sirlar,
 * uzantısı sir: VaultSecrets). İçerik zaten şifrelidir. Eklenti, doldurma ekranı ve arka plan işi (PostaWorker) aynı
 * dosyalara yazar: işler tek kilitle sırayla (geçici dosya ortak). Yazma geçici dosya + yeniden adlandırmayla yapılır: yarım
 * dosya kalmaz.
 */
class KeyFiles(private val directory: File, private val extension: String = "depo") {
    private val lock = Any()

    fun read(key: String): String? = synchronized(lock) {
        val file = file(key)
        if (file.exists()) file.readText(Charsets.UTF_8) else null
    }

    fun write(key: String, value: String) {
        synchronized(lock) {
            val target = file(key)
            val temp = File(target.parentFile, "${target.name}.yaziliyor")
            FileOutputStream(temp).use { output ->
                output.write(value.toByteArray(Charsets.UTF_8))
                output.fd.sync()
            }
            if (!temp.renameTo(target)) {
                temp.delete()
                throw IOException("Depo yazılamadı.")
            }
        }
    }

    fun remove(key: String) {
        synchronized(lock) { file(key).delete() }
    }

    /** Okuma ve yazma tek işte: arada başka bir yazma giremez. change null dönerse dosyaya dokunulmaz. */
    fun update(key: String, change: (String?) -> String?) {
        synchronized(lock) { change(read(key))?.let { write(key, it) } }
    }

    /**
     * Karşılaştırarak yazma: dosya hâlâ expected ise value yazılır (null: silinir) ve true döner; okunduğundan beri başka
     * biri yazdıysa (arka plan işi mektup ekledi) dokunulmaz, false döner. Uygulama gelen kutusunu böyle yazar
     * (StorageService.replaceItem; inceleme bulgusu O3).
     */
    fun replace(key: String, value: String?, expected: String?): Boolean = synchronized(lock) {
        if (read(key) != expected) return false
        if (value == null) remove(key) else write(key, value)
        true
    }

    /** Anahtarın dosyasının yolu (değişikliği dosyanın düğümünden anlamak için: VaultSecrets.stamp). */
    fun path(key: String): String = file(key).path

    private fun file(key: String): File {
        require(NAME.matches(key) && key != "." && key != "..") { "Geçersiz depo anahtarı." }
        return File(directory.apply { mkdirs() }, "$key.$extension")
    }

    private companion object {
        val NAME = Regex("^[A-Za-z0-9._-]{1,128}$")
    }
}
