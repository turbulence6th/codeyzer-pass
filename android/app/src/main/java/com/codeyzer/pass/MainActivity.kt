package com.codeyzer.pass

import android.os.Bundle
import android.webkit.CookieManager as WebViewCookies
import com.codeyzer.pass.plugins.AutofillPlugin
import com.codeyzer.pass.plugins.DeviceNamePlugin
import com.codeyzer.pass.plugins.FilesPlugin
import com.codeyzer.pass.plugins.GoogleDrivePlugin
import com.codeyzer.pass.plugins.KeychainPlugin
import com.codeyzer.pass.plugins.PeerNetworkPlugin
import com.codeyzer.pass.plugins.PermissionsPlugin
import com.codeyzer.pass.plugins.QrScannerPlugin
import com.codeyzer.pass.plugins.ScreenCapturePlugin
import com.codeyzer.pass.plugins.SecureClipboardPlugin
import com.codeyzer.pass.pano.SecureClipboard
import com.codeyzer.pass.plugins.SharedStoragePlugin
import com.codeyzer.pass.plugins.StoreReviewPlugin
import com.codeyzer.pass.plugins.StoreUpdatePlugin
import com.codeyzer.pass.plugins.TextScalePlugin
import com.codeyzer.pass.posta.PostaWorker
import com.getcapacitor.BridgeActivity
import java.net.CookieHandler

/** Uygulamanın kendi eklentileri köprüye burada kaydedilir (Capacitor yerel eklentileri kendiliğinden bulmaz). */
class MainActivity : BridgeActivity() {
    companion object {
        /** Uygulama önde mi: öndeyken arayüz kendisi eşitler, arka plan işi (PostaWorker) bakmaz. */
        @Volatile
        var visible = false
    }

    /** Kasanın alanları sistemin otomatik doldurmasına ve içerik yakalamasına gitmez (OwnScreens). */
    override fun getSystemService(name: String): Any? = if (OwnScreens.hidesService(this, name)) null else super.getSystemService(name)

    override fun onResume() {
        super.onResume()
        visible = true
    }

    /** Pano yalnız odaktayken okunabilir (SecureClipboard); öne gelince süresi dolmuş gizli metin silinir (inceleme bulgusu H6). */
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        SecureClipboard.focused = hasFocus
        if (hasFocus) SecureClipboard.clearIfDue(this)
    }

    override fun onPause() {
        visible = false
        super.onPause()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Ekran koruması içerik çizilmeden (inceleme bulgusu H21): ekran görüntüsü, kaydı ve son uygulamalar önizlemesi
        // kapalı. Kullanıcı Ayarlar'da ekran görüntüsüne izin verdiyse arayüz yüklenince kalkar (ScreenCapturePlugin)
        ScreenGuard.start(this)
        registerPlugin(KeychainPlugin::class.java)
        registerPlugin(SharedStoragePlugin::class.java)
        registerPlugin(DeviceNamePlugin::class.java)
        registerPlugin(PeerNetworkPlugin::class.java)
        registerPlugin(QrScannerPlugin::class.java)
        registerPlugin(GoogleDrivePlugin::class.java)
        registerPlugin(PermissionsPlugin::class.java)
        registerPlugin(AutofillPlugin::class.java)
        registerPlugin(FilesPlugin::class.java)
        registerPlugin(SecureClipboardPlugin::class.java)
        registerPlugin(ScreenCapturePlugin::class.java)
        // Yeni sürüm denetimi: yalnız arayüz sorunca Play Store uygulamasına sorar (Play'den kurulmuşsa)
        registerPlugin(StoreUpdatePlugin::class.java)
        // Mağaza değerlendirmesi: arayüz mutlu anda ister, kurulum kaynağı Play'i ya da AppGallery'yi seçer (14.6)
        registerPlugin(StoreReviewPlugin::class.java)
        // Sistemin yazı boyutu arayüze gider, WebView'in kendi yazı büyütmesi kapanır (ARAYUZ_KURALLARI.md 5.6)
        registerPlugin(TextScalePlugin::class.java)
        super.onCreate(savedInstanceState)
        refuseCookies()
        // Uygulama kapalıyken aynı ağdan ve Drive'dan mektup alınsın (kuruluysa dokunulmaz)
        PostaWorker.schedule(this)
    }

    /**
     * Uygulamanın yerel HTTP'si (Capacitor; site simgesi istekleri, 3.11) çerez saklamaz ve göndermez. Capacitor köprüyü
     * kurarken her çerezi kabul eden bir CookieHandler kurar (CapacitorCookies): sitenin çerezi WebView'in deposuna yazılır
     * ve sonraki istekte gider, site simgesini isteyen cihazı tanırdı (inceleme bulgusu G7, ayrıca bulunan). Köprü
     * super.onCreate içinde kurulur, bu yüzden ondan sonra kaldırılır; önceki sürümün sakladıkları da silinir. Uygulamanın
     * kendisi çerez kullanmaz (Drive belirteçle konuşur).
     */
    private fun refuseCookies() {
        CookieHandler.setDefault(null)
        WebViewCookies.getInstance().removeAllCookies(null)
    }
}
