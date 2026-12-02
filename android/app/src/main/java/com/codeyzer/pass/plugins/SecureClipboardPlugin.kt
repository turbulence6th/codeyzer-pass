package com.codeyzer.pass.plugins

import com.codeyzer.pass.pano.SecureClipboard
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * ClipboardService (Android; JS: src/services/clipboard/SecureClipboardService.ts, iPhone'unkiyle aynı sözleşme; inceleme
 * bulgusu H6). İş SecureClipboard'da: gizli işaret, yerel zamanlayıcı ve sistem alarmı, okumadan karar (ClipboardRule).
 */
@CapacitorPlugin(name = "SecureClipboard")
class SecureClipboardPlugin : Plugin() {
    @PluginMethod
    fun write(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Metin gerekli.")
        SecureClipboard.write(context, text, call.getBoolean("localOnly", false) == true, call.getDouble("expiresInSeconds"))
        call.resolve()
    }

    /** Kilitte: bekleyen gizli metin varsa kurala göre siler. */
    @PluginMethod
    fun clearIfUnchanged(call: PluginCall) {
        SecureClipboard.clearNow(context)
        call.resolve()
    }
}
