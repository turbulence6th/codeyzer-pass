package com.codeyzer.pass.plugins

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.codeyzer.pass.qr.QrScannerActivity
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * QrScannerService (Android): iOS'taki QrScannerPlugin'in sözleşmesi (src/services/qrScanner/CapacitorQrScannerService.ts).
 * Tarama ekranını platform açar (QrScannerActivity); iptal edilirse değer dönmez. Görüntüdeki QR'lar (Google
 * Authenticator'ın aktarma kodunun ekran görüntüsü) zxing-cpp ile cihazda okunur.
 */
@CapacitorPlugin(name = "QrScanner", permissions = [Permission(strings = [Manifest.permission.CAMERA], alias = "camera")])
class QrScannerPlugin : Plugin() {
    @PluginMethod
    fun isSupported(call: PluginCall) {
        call.resolve(JSObject().put("supported", context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)))
    }

    @PluginMethod
    fun scan(call: PluginCall) {
        if (getPermissionState("camera") != PermissionState.GRANTED) return requestPermissionForAlias("camera", call, "afterPermission")
        startActivityForResult(call, scanIntent(call), "afterScan")
    }

    /** Tarama ekranı; metinleri uygulamanın o anki dilinde JS'ten gelir (AGENTS.md 16). */
    private fun scanIntent(call: PluginCall) = Intent(context, QrScannerActivity::class.java).apply {
        for (key in QrScannerActivity.TEXTS) call.getString(key)?.let { putExtra(key, it) }
    }

    @PermissionCallback
    private fun afterPermission(call: PluginCall) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            return call.reject("Kamera izni yok. Ayarlar › Uygulamalar › Codeyzer Pass › İzinler'den kameraya izin ver ya da kodu yapıştır.", "kamera-izni")
        }
        startActivityForResult(call, scanIntent(call), "afterScan")
    }

    @ActivityCallback
    private fun afterScan(call: PluginCall, result: ActivityResult) {
        val value = result.data?.getStringExtra(QrScannerActivity.RESULT_VALUE)
        call.resolve(JSObject().apply { if (result.resultCode == Activity.RESULT_OK && value != null) put("value", value) })
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        QrScannerActivity.current?.finishWith(null)
        call.resolve()
    }

    @PluginMethod
    fun readImage(call: PluginCall) {
        val bytes = runCatching { Base64.decode(call.getString("data").orEmpty(), Base64.DEFAULT) }.getOrNull()
        val bitmap = bytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size) } ?: return call.reject("Görüntü okunamadı.")
        val values = runCatching { QrScannerActivity.reader().read(bitmap).mapNotNull { it.text?.takeIf(String::isNotEmpty) } }
            .getOrElse { return call.reject("Görüntüdeki QR okunamadı.") }
        call.resolve(JSObject().put("values", JSArray(values)))
    }
}
