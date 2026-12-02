package com.codeyzer.pass.vault

import android.content.Context
import java.io.File

/**
 * Şifreli depolar (StorageService, src/services/storage/NativeStorageService.ts): uygulamanın yedeklenmeyen klasöründe
 * anahtar başına bir dosya (noBackupFilesDir/kasa). İş KeyFiles'tadır; burası klasörü uygulamadan alır. Süreç boyunca
 * tek KeyFiles: eklenti, arka plan işi ve otomatik doldurma aynı kilidi kullanır.
 */
object VaultFiles {
    @Volatile
    private var files: KeyFiles? = null

    fun of(context: Context): KeyFiles =
        files ?: synchronized(this) { files ?: KeyFiles(File(context.noBackupFilesDir, "kasa")).also { files = it } }

    fun read(context: Context, key: String): String? = of(context).read(key)

    fun write(context: Context, key: String, value: String) = of(context).write(key, value)

    fun remove(context: Context, key: String) = of(context).remove(key)

    fun update(context: Context, key: String, change: (String?) -> String?) = of(context).update(key, change)

    fun replace(context: Context, key: String, value: String?, expected: String?): Boolean = of(context).replace(key, value, expected)
}
