import React from 'react';
import ReactDOM from 'react-dom/client';
import './ui/fonts';
import { applyMobileContentSecurity } from './services/contentSecurity';
import { getUiPlatform } from './services/uiPlatform';

// Telefonda içerik güvenliği politikası, arayüzün parçaları yüklenmeden önce (inceleme bulgusu G10)
applyMobileContentSecurity();

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

// Her platform sadece kendi arayüzünü yükler: eklenti kasa kodunu, uygulamalar eklenti kodunu taşımaz
if (getUiPlatform() === 'chrome') {
  // Eklenti kasa tutmaz: masaüstü uygulamasındaki kasaya bağlanır
  void import('./ui/extension/ExtensionApp').then(({ ExtensionApp }) =>
    root.render(
      <React.StrictMode>
        <ExtensionApp />
      </React.StrictMode>
    )
  );
} else {
  void Promise.all([
    import('./app/VaultApp'),
    import('./app/extensionGateway'),
    import('./app/autofill'),
    import('./app/siteIcons'),
    import('./app/permissions'),
    import('./app/updates'),
    import('./services/siteIcon/encodeIcon'),
    import('./services/appPlatform'),
    import('./ui/App'),
    import('./app/leaveLock'),
    import('./ui/keyboardFocus'),
    import('./ui/vaultKeys'),
  ]).then(
    ([
      { VaultApp },
      { createExtensionGateway },
      { connectAutofill },
      { connectSiteIcons },
      { connectPermissions },
      { connectUpdates },
      { encodeIcon },
      { createAppPlatform },
      { App },
      { guardLeaving, LeaveGuard },
      { modalOpen },
      { menuLockAllowed },
    ]) => {
      // Otomatik kilit "Uygulamadan çıkınca": dosya seçici, doğrulama, kamera, sistem ayarı sürerken kilitlenmez (leaveLock.ts)
      const leaveGuard = new LeaveGuard();
      const platform = guardLeaving(createAppPlatform(), leaveGuard);
      const app = new VaultApp(platform, {
        leaveGuard,
        // Mağaza değerlendirmesi arayüzün açık penceresinin (aktarmanın sonucu, onay) ya da görünmeyen sayfanın üstüne
        // istenmez (reviewPrompt.ts › calmOf)
        isCalm: () => !modalOpen() && document.visibilityState === 'visible',
      });
      // iPhone ve Mac: sistemin önerileri için site ve kullanıcı adları bildirilir
      const autofill = connectAutofill(app, platform.autofill, { visibility: platform.visibility });
      // Masaüstünde Chrome eklentisinin ve Mac otomatik doldurma uzantısının istekleri açık kasadan cevaplanır
      platform.extensionLink.listen(createExtensionGateway(app, { refreshAutofill: autofill.refresh }));
      // Ekran kilidi, uyku ve menü çubuğundaki "Kasayı kilitle" kasayı kilitler
      platform.lockSignals.subscribe(() => app.lock());
      // Mac'in uygulama menüsündeki "Kasayı kilitle" (⌘L): klavye kısayolu gibi açık pencerede kilitlemez (5.15)
      platform.lockSignals.onShortcutLock(() => {
        if (menuLockAllowed(modalOpen())) app.lock();
      });
      // Bilgisayar uykudan uyandı: eşler ve bulut kutusu yenilenir (kasa kilitliyken de)
      platform.lockSignals.onWake(() => app.onWake());
      // Uygulamadan çıkıldı (telefonda arka plan, masaüstünde küçültülen ya da gizlenen pencere): seçildiyse kilitler
      platform.lockSignals.onLeave(() => app.onBackground());
      // Uygulama görünür: öndeyken yakındaki eşler yoklanır (kartın "Bağlı" etiketi). Masaüstünde pencere gizli başlayabilir
      platform.visibility.onVisible(() => app.onVisible());
      void platform.visibility.isVisible().then((visible) => {
        if (visible) app.onVisible();
      });
      // Masaüstü: kasa açıkken menü çubuğu simgesi kilidi açık işarete döner (yalnız değişince bildirilir)
      let reportedUnlocked = false;
      app.subscribe(() => {
        const unlocked = app.getState().phase === 'unlocked';
        if (unlocked === reportedUnlocked) return;
        reportedUnlocked = unlocked;
        platform.lockSignals.reportUnlocked(unlocked);
      });
      // Site simgeleri sitenin kendisinden alınır, cihazın şifreli önbelleğinde durur (masaüstü ve telefonlar); Ayarlar › Genel ›
      // "Site simgelerini göster" kapalıyken hiçbir siteye sorulmaz
      connectSiteIcons(app, platform.siteIcons, encodeIcon);
      // Ayarlar › İzinler: yerel ağ, iCloud, kamera... kapalıysa görünür, eşitlemeyi durduranlar menüde işaretlenir
      const permissions = connectPermissions(app, platform);
      // Güncelleme: masaüstünde GitHub Releases, telefonda mağaza; şerit ve Ayarlar › Hakkında (eklentide ve tarayıcıda görünmez)
      const updates = connectUpdates(platform.updates);
      void app.start();
      root.render(
        <React.StrictMode>
          <App app={app} platform={platform} permissions={permissions} updates={updates} />
        </React.StrictMode>
      );
    }
  );
}
