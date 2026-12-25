# Uygulama dizinleri

Codeyzer Pass'in yazılım dizinlerindeki kayıtlarının tek kaynağı bu belgedir. Bu dizinlerin API'si yoktur: kaydı kullanıcı kendi hesabıyla açar, metin buradan yapıştırılır.

Neden (20 Aralık 2026): Google'da "password manager" aramasında yerimiz yok. Site 90 günde 497 kez gösterildi, 1 kez tıklandı; bize bağlantı veren bir site de yok. Dizinler iki iş görür: rakibinin alternatifini arayan kişi bizi orada bulur, Google da bağlantıyı görür.

Kurallar:
- Metinler sitedeki ve mağazalardaki iddialarla aynıdır (`magaza/guven.md` 4, ton kuralları).
- "Açık kaynak" yazılmaz, "kaynak kodu açık" (source-available) yazılır. Lisans FSL-1.1-ALv2'dir, OSI onaylı değildir (AGENTS.md 15.1).
- Koşulsuz "ücretsiz" yazılmaz. Erken erişim sözü `dokumanlar/LISANS_VE_GUVEN.md` 5'tedir.
- iPhone App Store'a girene kadar platformlarda anılmaz (AlternativeTo kaydı zaten iPhone onaylanınca açılır).

## AlternativeTo (alternativeto.net)

Kayıt: alternativeto.net › giriş › "Add new app". Onay birkaç gün sürebilir. **Ne zaman:** iPhone App Store'da onaylanınca (kullanıcının kararı, 20 Aralık 2026); o gün platformlara `iPhone` ve `iPad` eklenir, açıklamanın son cümlesinden "iPhone app in App Store review" çıkar.

- Ad: `Codeyzer Pass`
- Resmi site: `https://pass.codeyzer.com/en/`
- Kaynak kodu: `https://github.com/turbulence6th/codeyzer-pass`
- Fiyat ve lisans: `Free` (erken erişim sürdükçe; tam sürüm çıkınca `Freemium`'a çevrilir). "Open Source" seçilmez, kaynak kodu bağlantısı ayrı alana girer.
- Platformlar: `Android`, `Huawei AppGallery`, `Mac`, `Windows`, `Linux`, `Chrome`
- Etiketler: `password-manager`, `local-first`, `no-cloud`, `end-to-end-encryption`, `two-factor-authentication`, `totp`, `autofill`, `passwordless`
- Alternatifi olduğu uygulamalar (kaydın görüneceği sayfalar): `Google Authenticator`, `KeePassXC`, `KeePassDX`, `Bitwarden`, `Enpass`, `Google Password Manager`, `Apple Passwords`, `LastPass`
- Özellikler (dizinin listesinden seçilir): `Autofill`, `Password Generator`, `Two-factor authentication`, `Sync between devices`, `No registration required`, `Encrypted backup`, `Browser extension`

### Kısa açıklama

```text
A password manager with no server and no master password. Your vault stays on your own devices; your phone and computer sync directly on Wi-Fi or through your own iCloud or Google Drive.
```

### Açıklama

```text
Codeyzer Pass is a password manager without a server. Your vault lives only on your own devices, each one encrypting it with its own key. There's no account and no master password: your fingerprint, face, Windows Hello or device password unlocks it.

- Syncs your phone and computer directly on the same Wi-Fi; away from home, through a hidden folder in your own iCloud or Google Drive, end-to-end encrypted.
- Devices pair with a QR code and a security code you compare on both screens.
- Autofills on Android (Chrome included), Mac, Windows and Linux; the Chrome extension fills from the app on your computer.
- Moves your Google Authenticator codes in one go and fills two-factor codes; they sync and go into your encrypted backup.
- Encrypted backup file you can open without the app.
- No analytics, no ads, no account. Source code available on GitHub; the security page lists what it protects against and what it doesn't.

Early access: every feature is free. When the full version comes out, some features will be paid; for everyone who set up their vault during early access, they all stay free.

Known limits: no import from other password managers yet, no independent security audit, iPhone app in App Store review.
```
