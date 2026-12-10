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
    ]) => {
      const platform = createAppPlatform();
      const app = new VaultApp(platform);
      // iPhone ve Mac: sistemin önerileri için site ve kullanıcı adları bildirilir
      const autofill = connectAutofill(app, platform.autofill, { visibility: platform.visibility });
      // Masaüstünde Chrome eklentisinin ve Mac otomatik doldurma uzantısının istekleri açık kasadan cevaplanır
      platform.extensionLink.listen(createExtensionGateway(app, { refreshAutofill: autofill.refresh }));
      // Ekran kilidi, uyku ve menü çubuğundaki "Kasayı kilitle" kasayı kilitler
      platform.lockSignals.subscribe(() => app.lock());
      // Bilgisayar uykudan uyandı: eşler ve bulut kutusu yenilenir (kasa kilitliyken de)
      platform.lockSignals.onWake(() => app.onWake());
      // Site simgeleri sitenin kendisinden alınır, cihazın şifreli önbelleğinde durur (masaüstü ve telefonlar); Ayarlar › Genel ›
      // "Site simgelerini göster" kapalıyken hiçbir siteye sorulmaz
      connectSiteIcons(app, platform.siteIcons, encodeIcon);
      // Ayarlar › İzinler: yerel ağ, iCloud, kamera... kapalıysa görünür, eşitlemeyi durduranlar menüde işaretlenir
      const permissions = connectPermissions(app, platform);
      // Masaüstü: GitHub Releases'tan güncelleme; şerit ve Ayarlar › Hakkında (diğer platformlarda görünmez)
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
