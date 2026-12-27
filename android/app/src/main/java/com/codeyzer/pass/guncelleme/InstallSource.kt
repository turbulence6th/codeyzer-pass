package com.codeyzer.pass.guncelleme

import android.content.Context
import android.os.Build

/**
 * Bu kurulumun mağazası (yeni sürüm denetimi ve mağaza değerlendirmesi; DUYURU_BILDIRIMLERI.md 17.2): kurulum kaynağı yalnız
 * yerel sorgudur, Android 11 ve sonrasında getInstallSourceInfo, öncesinde getInstallerPackageName. Elle ya da bilinmeyen
 * kaynaktan kurulan için null.
 */
object InstallSource {
    fun store(context: Context): StoreUpdates.Store? = StoreUpdates.store(
        runCatching {
            val packages = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) packages.getInstallSourceInfo(context.packageName).installingPackageName
            else @Suppress("DEPRECATION") packages.getInstallerPackageName(context.packageName)
        }.getOrNull(),
    )
}
