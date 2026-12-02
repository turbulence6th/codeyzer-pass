package com.codeyzer.pass

import android.content.Context
import android.os.Build
import android.view.autofill.AutofillManager
import android.view.contentcapture.ContentCaptureManager

/**
 * Uygulamanın kendi ekranları (MainActivity, autofill/AutofillActivity) sistemin otomatik doldurmasına ve içerik
 * yakalamasına kapalı: etkinlik bu hizmetler sorulunca "yok" der (getSystemService null), otomatik doldurması olmayan
 * cihazdaki gibi; Android'in kendi kodu da web görünümü de bunu bekler. importantForAutofill yetmedi: web görünümü
 * (Chromium) alana girilince doldurma oturumunu kendisi açıyor, seçili hizmete ve Google'ın ek doldurmasına (Android
 * System Intelligence) alanın değeri gidiyordu; Google'ın doldurması seçili cihazda kayıt formundaki parola da giderdi.
 * İlk dokunuştaki oturum klavyeyi de geciktiriyordu. Otomatik doldurmanın durumunu soran kod uygulama bağlamını kullanır.
 */
object OwnScreens {
    // Hizmetlerin adları ("autofill", "content_capture") herkese açık sabit değil: sınıftan sorulur
    fun hidesService(context: Context, name: String): Boolean =
        name == context.getSystemServiceName(AutofillManager::class.java) ||
            (Build.VERSION.SDK_INT >= 29 && name == context.getSystemServiceName(ContentCaptureManager::class.java))
}
