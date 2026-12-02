package com.codeyzer.pass

import android.app.Application
import androidx.work.Configuration

/**
 * WorkManager ilk kullanımda başlar (WorkManager.getInstance; PostaWorker'ı kuran uygulama ya da işi çalıştıran sistem):
 * kendi başlatıcısı (androidx.startup, manifestte kaldırıldı) her süreç açılışında veritabanını hazırlıyordu, otomatik
 * doldurma için açılan süreçte de. Süreç çoğu zaman bir giriş alanına dokunulunca açılır; öneriyi o kadar geciktiriyordu.
 */
class CodeyzerApplication : Application(), Configuration.Provider {
    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder().build()
}
