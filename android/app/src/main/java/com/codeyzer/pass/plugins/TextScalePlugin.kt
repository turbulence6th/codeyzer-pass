package com.codeyzer.pass.plugins

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * TextScaleService (src/services/textScale/): sistemin yazı tipi boyutu (Ayarlar › Ekran › Yazı tipi boyutu; ARAYUZ_KURALLARI.md
 * 5.6, ANDROID_UYGULAMASI.md 14.1). WebView yazıları kendisi de büyütür (textZoom, açılışta yazı tipi ölçeği × 100): sınırsız
 * (2×'e kadar) ve yalnız yazıyı, sabit yükseklikli kutular taşıyordu. O kapatılır, ölçek arayüze gider; arayüz iPhone'daki
 * gibi sınırlayıp uygular. Ayar değişince etkinlik yeniden kurulur (manifestte `fontScale` yok), arayüz yeniden okur.
 */
@CapacitorPlugin(name = "TextScale")
class TextScalePlugin : Plugin() {
    override fun load() {
        val webView = bridge.webView
        webView.post { webView.settings.textZoom = 100 }
    }

    @PluginMethod
    fun get(call: PluginCall) {
        call.resolve(JSObject().put("scale", context.resources.configuration.fontScale.toDouble()))
    }
}
