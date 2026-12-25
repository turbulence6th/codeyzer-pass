English · [Türkçe](#türkçe)

# Codeyzer Pass

**A serverless password manager.** Your passwords live only on your devices.

[![License: FSL-1.1-ALv2](https://img.shields.io/badge/License-FSL--1.1--ALv2-blue.svg)](LICENSE.md)

Codeyzer Pass has no server. Your vault isn't on a server of ours; it lives only on your devices, encrypted. Your devices find each other on the same network and sync end-to-end encrypted; when you're away from home, changes travel as letters sealed to the receiving device, through a hidden box in your own iCloud or Google Drive. The app doesn't ask you to create an account or a master password.

> What we don't have can't be stolen from us.

Website: [pass.codeyzer.com](https://pass.codeyzer.com) · [Privacy policy](https://pass.codeyzer.com/en/privacy/) · [Security: what it protects against, and what it doesn't](https://pass.codeyzer.com/en/security/)

Hard questions (has it been audited, who makes it, how does it make money, can I verify the packages): [FAQ](#faq)

---

## Platforms

| Platform | Version | Unlocks the vault |
|---|---|---|
| iPhone and iPad | iOS and iPadOS 17 and later | Face ID, Touch ID or the device passcode |
| Android | Android 8 and later | Strong biometrics (such as a fingerprint) or the screen lock |
| Mac | macOS 13 and later, Mac with Apple silicon | Touch ID, Apple Watch or the Mac's password |
| Windows | Windows 10 and 11 (x64) | Windows Hello: face, fingerprint or PIN |
| Linux | x64, `.deb` and `.rpm`; Ubuntu 24.04, Debian 12, Fedora 40 or later (tested on Ubuntu 26.04 and Fedora 44) | The desktop's authentication dialog (polkit): your account password, or a fingerprint if set up |
| Chrome extension | Chrome, Edge, Brave and Opera on Mac and Windows; on Linux the distribution packages of Chrome, Edge, Brave and Chromium (not Snap or Flatpak) | The vault is in the app on the computer, which unlocks it |

The app is available in Turkish and English.

---

## Features

### No master password
Each device generates its own keys and keeps them in the operating system's secure storage. The device's own authentication unlocks the vault (see the table above); biometrics aren't required, the device password is enough. The operating system does the authentication, and no biometric data reaches the app. If the authentication that would unlock the vault isn't set up on the device (Windows Hello's PIN on Windows; the polkit rule or the desktop's keyring on Linux), no vault is created and the app tells you what to do.

### Autofill

| Where | How |
|---|---|
| iPhone and iPad | The system's AutoFill provider: passwords and passkeys in Safari and in apps, and verification codes on iOS 18 and later. Settings › General › AutoFill & Passwords › Codeyzer Pass. |
| Android | The system's autofill service: passwords in apps and browsers; offers to save a new password you enter. In Chrome, "Autofill using another service" must be selected (the app shows this in Settings › Permissions). |
| Mac | The AutoFill extension: passwords in Safari and in apps, and verification codes on macOS 15 and later. System Settings › General › AutoFill & Passwords (on macOS 13, Privacy & Security › Extensions). |
| Chrome extension (Mac, Windows, Linux) | The site's accounts below the login field, the verification code in the code field, the password step in multi-step logins; after you log in, it offers to save a new password or update a changed one (an update can be undone for 5 minutes). |
| Linux | In the browser with the Chrome extension; in other apps, copy passwords from the app. |

Accounts are suggested by the item's site (its registrable domain): your account isn't suggested on a fake page at a different address, and if you pick another site's account from search, you're asked before it's filled. The Chrome extension and Android also ask first on an unencrypted (http) page. The system's suggestion list gets the site and username, never the password; the password is handed over only for the account you choose.

### Verification codes
- The code lives in the account's item: it syncs with the item and goes into the encrypted backup. An item can also hold only a code. TOTP (RFC 6238; SHA-1, SHA-256, SHA-512; 6–8 digits); counter-based codes (HOTP) aren't supported.
- Adding: scan the QR code with your phone, or paste the setup key or an `otpauth://` link. On Mac and iPhone, if Codeyzer Pass is chosen for verification codes in the system settings, a site's setup QR opens straight in the app.
- Bulk transfer from Google Authenticator: its "Transfer accounts" QR codes are read on the phone with the camera, from a screenshot or by pasting a link; you choose which item each account goes to. The computer app doesn't use the camera or read QR codes: do the transfer on your phone, and the codes reach your computer through sync.
- The Codes screen shows all codes live; tap one to copy it, and like a password it's cleared from the clipboard after the "Clear clipboard" time in Settings. Codes are filled by the Chrome extension, iPhone (iOS 18 and later) and Mac (macOS 15 and later); Android's autofill doesn't fill code fields yet.
- A code's key never goes to the extension or the page: the extension only gets the current code.

### Passkeys
- On iPhone and iPad, Codeyzer Pass is a passkey provider: it creates passkeys in Safari and in apps and signs in with them. The key (ES256, ECDSA P-256) is kept in the item's secret part, syncs to your other devices with the item and goes into the encrypted backup.
- On Mac, Windows and Android it isn't a system provider yet; the key shows in the item there. The Chrome extension isn't a provider: in Chrome on your computer, use Chrome's option to use a passkey from another device, scan the QR and sign in with the key on your iPhone.
- The private key never goes to the extension, the page or any list.

### Sync
- **On the same network:** devices find each other with mDNS (Bonjour, `_codeyzer._tcp`) and connect directly; no internet needed. The app doesn't put the device's name, ID or key in the announcement: the announcement's name changes every 10 minutes, and only paired devices recognize its labels. The network name the announcement shows comes from the operating system; on a Mac it's usually the computer's name.
- **Away from home, iCloud on Apple devices:** the letter waits in a hidden box in your own iCloud space and is deleted once the recipient picks it up; iCloud's silent notification announces a new letter. Settings › Sync › "Sync from anywhere with iCloud" (on by default).
- **Away from home, optional Google Drive:** takes iCloud's place on Android, Windows and Linux; it can also be turned on on Mac and iPhone, as a shared cloud with devices that have no iCloud. Settings › Sync › "Sync from anywhere with Google Drive" (off by default). The only permission is `drive.appdata`: the app can't see the other files in your Drive. All devices connect with the same Google account. Since we have no server to send notifications, the box is checked at intervals. Not available on Android devices without Google Play services (Huawei).
- **Even while the vault is locked:** a change is sealed separately for each device while the vault is open, and held. A locked device picks up letters without opening them and processes them when the vault is unlocked. On iPhone, waiting letters are fetched the moment the autofill list opens; on Android, while the app is closed, a background job (at most every 15 minutes) picks them up from the same network and from Drive. The keys needed for the network aren't the vault key and can't open any letter.
- **Conflicts:** for each item the latest change wins (hybrid logical clock, HLC); a deleted item doesn't come back from an old copy.
- **Indicators:** "Synced on N devices" on an item, or where the change is waiting; each device's status on the Devices screen.

### Encrypted backup
- Settings › Backup › "Create encrypted backup": the whole vault (passwords, verification codes, passkeys) is written to a single file encrypted with a password you choose; you pick where it goes. It's meant for something you keep at hand, such as a USB drive: since it's only as strong as its password, don't upload it to the cloud or send it by email. You're asked to authenticate again, even with the vault open.
- The password needs at least 14 characters, or 10 if the strength meter says "Strong". If you forget it, the backup can't be opened, not even by us.
- Restoring: with the vault open, Settings › Backup › "Restore from backup" (the backup is merged into the vault; you see first what will change); if all your devices are lost, "Restore from backup" on the new device's first screen.
- The format is documented (PBKDF2-SHA-256 and AES-256-GCM; [YEDEK_VE_KURTARMA.md](dokumanlar/YEDEK_VE_KURTARMA.md) 3.13).
- To open it without the app, the [backup opener](yedek-acici/): a single MIT-licensed HTML file. The app saves it next to your backup: **Save opener too** after a backup, or any time from Settings › Backup › **Save the backup opener**. It runs in a browser, makes no network requests at all (its own Content Security Policy enforces this in the browser too) and opens offline. It only displays: it shows your items, the password and the current verification code on screen; there's no export, and it writes nothing to a file or the clipboard.
- Not available in the Chrome extension (the vault is in the app on the computer). A cloud backup with a recovery key isn't available yet.

### Adding and removing devices
- **Adding:** on a device with the vault open, Devices › Add new device; the new device scans the QR, and the same 6-digit security code is confirmed on both screens. When a computer joins, the computer shows the QR and a phone with the vault open scans it: computers don't use the camera, so pairing two computers takes a phone in between. No account, IP address or password is entered. Adding a device asks you to authenticate again even with the vault open; every device that joins the list is announced on all your devices.
- **Removing:** Devices › device › Remove from list. No new passwords go to the removed device, and its boxes in iCloud and Google Drive are deleted. The passwords it has seen stay on it: change the passwords of your important accounts on their sites. The dialog also shows the devices that joined through that device, and you can remove them together.
- **Deleting the vault on this device:** Settings › This device › "Delete the vault on this device" deletes the vault from that device only and doesn't touch your other devices.

### Other
- Password generator and password strength meter.
- Auto-lock: after the inactivity time you choose; on Mac and Windows also when the screen locks or the computer sleeps. The desktop app runs in the menu bar, notification area or system tray; closing the window doesn't lock the vault.
- Clipboard: a copied password is cleared at the end of the time you choose and when the vault locks. On Apple devices it stays on that device's clipboard only and doesn't pass to your other Apple devices; on Windows it stays out of clipboard history and the cloud clipboard; on Android it's marked as sensitive. Linux has no such marker: the desktop's clipboard history may keep the password.
- On Android, screenshots and screen recording are blocked by default (Settings › Security › "Allow screenshots"); on iPhone the vault isn't visible in the app switcher.
- Desktop updates: the Mac, Windows and Linux apps get new versions from this repository's GitHub Releases. A new version is announced with its notes, downloaded only when you ask, and installed when you restart or quit. An update whose signature doesn't check out isn't installed: on Mac the Developer ID and notarization, on Windows the code signing certificate, on Linux our own Ed25519 signature are verified. Automatic checking can be turned off in Settings › About.
- Phone and tablet updates: the store installs them. The iPhone, iPad and Android apps only check for a new version: they read a small file listing the version live in each store (`surumler.json`, version numbers only) from this repository's latest GitHub release, at launch and when you return to the app, at most every 12 hours. If there's a newer one, "Update" opens the app's page in its own store (App Store, Google Play or AppGallery). An Android app installed from anywhere else doesn't check. Automatic checking can be turned off in Settings › About.

---

## How it works

### Who can see what

| Who | What they can see |
|---|---|
| Us | Nothing from your vault or about how you use the app. No account, no analytics or crash reports; only feedback you choose to send from the desktop app (Settings › Support) reaches us: your text and, if you add them, your e-mail address and a screenshot. |
| Apple, if iCloud sync is on | When, and how large, a sealed letter was left in which of your devices' boxes. Not what's inside the letter. |
| Google, if you connected Google Drive | When, and how large, a sealed letter was left in which of your devices' boxes, in the hidden app folder in your Drive. Not what's inside the letter. |
| GitHub, in the Mac, Windows, Linux, iPhone, iPad and Android apps | Your IP address and the requested file (on desktop, platform and version; on phones and tablets, the file listing the store versions) when checking for updates. Nothing from your vault or about how you use the app; requests carry no account, cookie or device-specific ID. You can turn off automatic checking in Settings › About. |
| Someone on the same network (e.g. a café's Wi-Fi) | That there's a Codeyzer Pass device on the network and that two devices are talking; that two devices announcing the same label are paired; the announcement shows the network name the operating system gives the device (on a Mac, usually the device's name). Not your device's ID, how many devices you have or what's said. |
| The sites in your items | Your IP address, from the request made to the site itself to show its icon, as with any site visit. The Chrome extension doesn't make this request. If you turn off Settings › General › "Show site icons", no request goes to any site from that device. |

### What is stored where

| What | Where |
|---|---|
| Your items in readable form | Only in that device's memory while the vault is open; released when the vault locks. Never written to disk in plain text. |
| Vault | On each device's own disk, encrypted with that device's own key (AES-256-GCM). There's no shared vault key across devices: if one device's key is compromised, the others' aren't affected. |
| Device keys | In the operating system's secure storage: the Keychain on iPhone (this device only, bound to authentication), the security chip (Secure Enclave) on Mac, the Keystore on Android, Windows Hello's key in the TPM on Windows, the desktop keyring on Linux (GNOME Keyring or KWallet); on Linux the vault key is also sealed to the computer (to the TPM, if present) with `systemd-creds`, and the seal is opened by a helper that polkit asks about. |
| Master password | None. |
| iCloud and Google Drive | Not the vault; only sealed letters waiting for their recipient. |
| The system's autofill suggestions | Site and username, not the password: in the system's suggestion store on iPhone and Mac, and on Android in an encrypted file that can be read before unlocking. Usernames are suggested even while the vault is locked. |
| Chrome extension | Not the vault; only the key of its pairing with the app on the computer and the "don't ask on this site" list. |

### Sync flow

```
┌────────────────────────┐                           ┌────────────────────────┐
│ Device with vault open │                           │       New device       │
│      (e.g. a Mac)      │                           │    (e.g. an iPhone)    │
├────────────────────────┤                           ├────────────────────────┤
│ Vault encrypted with   │                           │ Vault encrypted with   │
│ its own key            │                           │ its own key            │
│ (AES-256-GCM)          │                           │ (AES-256-GCM)          │
│                        │                           │                        │
│ QR: public keys,       │   1. Pairing via QR       │ Scans the QR, trusts   │
│ one-time secret        │ ─────────────────────────▶│ the Mac's key          │
│                        │   same security code      │                        │
│ Confirm security code  │   on both screens         │ Shows the same code    │
│                        │                           │                        │
│ mDNS announcement:     │   2. Discovery on the     │ mDNS announcement:     │
│ changing name, labels  │ ◀────────────────────────▶│ changing name, labels  │
│ only peers recognize   │      same network         │ only peers recognize   │
│                        │                           │                        │
│ Seals the change to    │   3. Sealed letter        │ Opens it only with its │
│ the recipient          │ ─────────────────────────▶│ own private key,       │
│                        │  ECDH P-256 + ML-KEM-1024 │ verifies the sender    │
│                        │   ML-DSA-87 signature     │                        │
│                        │   AES-256-GCM             │                        │
└────────────────────────┘                           └────────────────────────┘
```

- **Seal:** each letter is sealed to the receiving device's public key, with a new ephemeral key every time; only the recipient can open it. The sender is verified by a second ECDH between its own key and the recipient's: another device can't produce a letter in the sender's name. The envelope carries no device ID, name or key; a captured and replayed message is rejected.
- **Hybrid seal:** if both devices support it, quantum-resistant ML-KEM-1024 is added alongside ECDH P-256; a letter can't be opened unless both are broken. A letter copied today stays closed even if ECDH is broken by a quantum computer in the future, as long as ML-KEM isn't. With a device that doesn't support it, today's seal (ECDH P-256) is used.
- **Hybrid signature:** a supporting device signs each of its letters and each of its operations in the device list with quantum-resistant ML-DSA-87 as well as the classic authentication (ECDH, ECDSA P-256). A device that knows its key rejects a letter or operation whose signature is missing or doesn't match: removing the signature doesn't fall back to classic authentication, and the key can't be removed or replaced. With a device that doesn't support it, the classic signature is used.
- **Trusted devices** are on a signed list (ECDSA P-256, and ML-DSA-87 on supporting devices): only a device paired via QR, or added by a device on the list, gets on it; letters from a removed device are rejected.
- **Away from home,** the same letter is left in the recipient's hidden box in iCloud or Google Drive if the recipient isn't on the same network; the local network is tried first.

### Cryptography

| Algorithm | Used for |
|---|---|
| **AES-256-GCM** | The vault on the device (item ID, timestamp and deletion marker bound to the encrypted content), the content of letters and of the backup file |
| **ECDH P-256** | Sealing to the recipient (a new ephemeral key for every letter), verifying the sender, the discovery key of two paired devices |
| **ML-KEM-1024** (FIPS 203) | The hybrid seal, together with ECDH P-256; NIST's highest security category (5). With WebCrypto on desktop and on Android (Android System WebView 156 and later); with Apple's CryptoKit on iPhone and iPad with iOS 26 and later |
| **ML-DSA-87** (FIPS 204) | The hybrid signature, alongside the classic signature: the sender of every letter and every operation in the device list; NIST's highest security category (5). The key is derived from the vault key and never leaves the device. Platforms as for ML-KEM |
| **ECDSA P-256** | The signed device list (adding and removing devices, announcing the device name and the ML-KEM and ML-DSA keys); passkeys (ES256) |
| **HKDF-SHA-256, HMAC-SHA-256** | Key derivation, discovery labels in the announcement, proof of knowing the QR's secret during pairing |
| **SHA-256** | Device ID, security code, the short sync summary |
| **PBKDF2-SHA-256** | The key from the backup password: a 16-byte random salt; the number of rounds is measured on the device making the backup so that derivation takes about a second (at least 600,000, at most 5 million) and is stored in the file. The password is normalized to NFC. |

Every encryption uses a new, random IV: even if you save the same password twice, the encrypted outputs differ. The core (`src/core/`) uses only WebCrypto; the app has no third-party crypto library. The native parts that run outside the UI (the phones' autofill, background jobs that fetch letters, ML-KEM and ML-DSA on iPhone) use the operating system's own library: CryptoKit on Apple, `javax.crypto` on Android.

### What it doesn't protect against
No software protects against everything. The known limits (with the partly protected cases, detailed on the [security page](https://pass.codeyzer.com/en/security/)):

- **A compromised, unlocked device:** while the vault is open, your items are in that device's memory; no design can protect that.
- **The device together with its lock:** whoever gets your device together with its password opens the vault too. Use a strong device password.
- **Losing all your devices:** without an encrypted backup the vault is gone too; we can't bring it back.
- **Phishing:** if you paste or type a password into a fake page yourself, we can't stop it; verification codes can be typed into a fake page too.
- **Malware running under your account on your computer:** it can ask the open vault for passwords and make the vault's authentication dialog appear (with its own text on Windows, without being able to change the text on Linux). It can't take the key without a prompt while the vault is locked.
- **A device that isn't quantum-resistant:** communication with a device that doesn't support ML-KEM and ML-DSA (an iPhone older than iOS 26, an Android System WebView that isn't updated, an old app version) uses the classic seal and signature; against an active attacker with a quantum computer, that device is protected only classically too.
- **The moment of transition:** when a device first announces its ML-DSA key and when a new device joins the vault, the keys are learned over a path protected by the classic signature: against an active attacker with a quantum computer who intervenes at exactly that moment, protection is classic.
- **Forward secrecy:** if a device's private key is compromised, old letters sent to that device can be opened too.
- **Backup file:** it's only as strong as the backup password.

---

## Verify it yourself

### Network traffic
Codeyzer Pass connects only to the following, and sends requests to no other address:

- **Your paired devices**, on the same local network.
- **Apple iCloud**, on Apple devices, if iCloud sync is on.
- **Google** (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), only if you connected Google Drive.
- **GitHub** (`api.github.com`, `github.com` and `release-assets.githubusercontent.com` for files), for updates. In the Mac, Windows and Linux apps the release list is checked at launch and every 6 hours, and a new version is downloaded only if you ask. In the iPhone, iPad and Android apps a small file listing the version live in each store is read at launch and when you return to the app, at most every 12 hours (only `github.com` and `release-assets.githubusercontent.com`; the file holds nothing but version numbers); the store installs the update. An Android app installed from anywhere other than Google Play or AppGallery never checks. With Settings › About › "Check for updates automatically" off, it connects only when you check. As with any request, GitHub sees your IP address and the requested file (on desktop, platform and version); requests carry no account, cookie or device-specific ID, and nothing from your vault is sent.
- **The sites in your items**, to show their icons. The icon is taken directly from the site itself, not through an intermediary service: only the site's home page and icon file are requested; the address's path and query and cookies aren't sent, and only public addresses are contacted. As with any site visit, the site sees your IP address. The Chrome extension doesn't make these requests; it takes the icon from Chrome's own cache. With Settings › General › "Show site icons" off, these requests never leave that device (the setting is per device; turning it off deletes the icons on that device, and items show their initial).
- **Codeyzer's feedback server** (`feedback.codeyzer.com`), only when you send feedback from the Mac, Windows or Linux app (Settings › Support › "Send feedback"). The app never connects to it otherwise.

There's no telemetry, analytics or any other service. You can see this yourself with a network monitor (such as Little Snitch or LuLu). The Chrome extension doesn't connect to the internet: it only talks to the Codeyzer Pass app on the same computer, through Chrome's native messaging.

This list matches the one in the privacy policy ([Addresses the app connects to](https://pass.codeyzer.com/en/privacy/#connections)). Before the app connects to a new address, the policy is updated first.

### Source code

| Where | What |
|---|---|
| `src/core/crypto/` | Device identity, on-device encryption (`LocalCipher.ts`), sealed envelope and hybrid seal (`envelope.ts`, `kem.ts`) |
| `src/core/sync/` | Sync protocol and replay protection (`SyncEngine.ts`), signed device list (`DeviceRegistry.ts`) |
| `src/core/discovery.ts` | The mDNS announcement that doesn't identify the device |
| `src/core/pairing.ts` | Pairing via QR and the security code |
| `src/core/post.ts` | Sync while the vault is locked (post) |
| `src/core/backup.ts` | Encrypted backup file |
| `yedek-acici/yedek-acici.html` | The page that opens a backup without the app (MIT, offline, a single file) |
| `src/app/VaultApp.ts` | Creating, unlocking and locking the vault; what is stored where |
| `src/app/extensionGateway.ts`, `desktop/src/extensionBridge.ts` | The Chrome extension's requests and its bridge |
| `src/contentScript/` | The extension's script on the page: finding fields, filling, offering to save |
| `ios/App/AutoFillExtension/`, `apple/Sources/CodeyzerKasa/` | iPhone's AutoFill extension: decrypting the vault, verification codes, passkeys |
| `desktop/mac/doldurma/` | Mac's AutoFill extension |
| `android/app/src/main/java/com/codeyzer/pass/autofill/` | Android's autofill service |
| `dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md` | Detailed architecture and threat model |
| `AGENTS.md` | The project's rules and the map of all documents |

### Disk
In the vault's storage, items and the device list are encrypted with the vault key: no site name, username or password appears in plain text. Only the item ID, the timestamp of the last change and the deletion marker are in the clear, for the sync summary; they're bound to the encrypted content, so an altered item won't open. Waiting letters are sealed to the receiving device. Keys are in the operating system's secure storage.

---

## Building it yourself

### Requirements
- Node.js 24.7 or later. Dependencies: `npm ci`; for the desktop app also `npm --prefix desktop ci`.
- Mac: Xcode and an Apple developer account. Windows: Visual Studio's C++ workload and the Windows SDK. Linux: a C compiler (`cc`), and `rpmbuild` for `.rpm` (the `rpm` package on Ubuntu). iPhone: Xcode and CocoaPods. Android: JDK 21 and the Android SDK.

### Commands

```bash
npm start                    # the UI in a browser (http://localhost:3000): no biometrics, the lock opens with a tap
npm run build                # UI and Chrome extension: dist/
npm run desktop              # desktop app, development build (Mac, Windows, Linux)
npm run desktop:paket        # Mac: signed app, DMG (first install) and update zip, desktop/paket/
npm run desktop:paket:win    # Windows: installer (on Windows)
npm run desktop:paket:linux  # Linux: .deb and .rpm (on Linux)
npm run build:ios            # builds the UI and copies it into the iOS project
npm run build:android        # builds the UI and copies it into the Android project
```

**Chrome extension:** `npm run build`, then `chrome://extensions` › Developer mode › Load unpacked › `dist/`. When the extension's parts change, reload it there and refresh open tabs. The extension talks to the desktop app on the same computer: the development build (`npm run desktop`) recognizes the extension loaded from `dist/`. The package only talks to the store extension: build your own package for use with the extension loaded from `dist/` with the `CZ_GELISTIRME_EKLENTISI=1` environment variable.

**Mac:** the Chrome bridge, the network and iCloud helper (`Codeyzer Pass Sync`) and the AutoFill extension are signed during the build: your team's developer account must be signed in to Xcode. `npm run desktop:paket` needs your team's Developer ID certificate. The development build uses iCloud's development environment: it syncs with the packaged app and the phone only on the same network.

**Windows:** the build compiles the Windows helper (Windows Hello, clipboard, firewall, Chrome bridge) with Visual Studio's C++ tools. Both ends of the Chrome bridge check the helper's signature: the development build signs the helper with the `CN=Codeyzer Test` code signing certificate in the user's certificate store (the certificate must be trusted), and the package is signed with `CZ_WIN_SIGN=1`. With an unsigned helper the app works but the Chrome bridge doesn't; SmartScreen also warns about an unsigned installer.

**Linux:** the vault is unlocked with polkit; install the rule once for the development build (the package installs it itself):

```bash
sudo install -m 644 desktop/linux/com.codeyzer.pass.policy /usr/share/polkit-1/actions/
```

The build compiles the Chrome bridge (`desktop/linux/kopru.c`) and a small native module with `cc`. The package installs the bridge as a setgid program of its own group (`codeyzer-pass`), and the app answers only connections that carry that group. The development build's bridge isn't setgid, so the development app doesn't check it.

Ubuntu 24.04 and later restrict unprivileged user namespaces with AppArmor, so the development Electron can't open its sandbox. `--no-sandbox` isn't used: a profile that grants Electron the namespace permission is installed once (like the profile the package installs; its path is the development Electron with the repository's full path). Write it to `/etc/apparmor.d/codeyzer-pass-gelistirme` and load it with `sudo apparmor_parser -r /etc/apparmor.d/codeyzer-pass-gelistirme`:

```
abi <abi/4.0>,
include <tunables/global>

profile codeyzer-pass-gelistirme "/depo/yolu/desktop/node_modules/electron/dist/electron" flags=(unconfined) {
  userns,
}
```

**iPhone:** `npm run build:ios`, then `npx cap open ios` › choose your device › Run. On the first build Xcode registers the identifiers and the App Group with your developer account. For autofill, on the phone go to Settings › General › AutoFill & Passwords › Codeyzer Pass.

**Android:** `npm run build:android`, then:

```bash
cd android
./gradlew assembleDebug    # JDK 21
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Or in Android Studio with `npx cap open android`. For autofill, in the app go to Settings › Permissions › Autofill.

### Your own identifiers
Signing, iCloud and the Google clients are tied to the official app's accounts. Replace them with your own in your build:

- **Apple team** (`4JNG5348BY`): `DEVELOPMENT_TEAM` in the Xcode projects. The team-prefixed app group, signature checks and launch constraints carry it too; find them all with `git grep 4JNG5348BY`.
- **Apple identifiers:** bundle ID `com.codeyzer.pass` (iPhone and Mac) and its extensions (`com.codeyzer.pass.autofill`, the Mac network helper `com.codeyzer.pass.ag`), App Group `group.com.codeyzer.pass.v4`, iCloud container `iCloud.com.codeyzer.pass`. These are registered to the team: they change when you build with another team.
- **Mac signing identity:** `desktop/package.json` › `build.mac.identity`.
- **Windows signing:** the certificate's thumbprint in `desktop/derleme/windows-imza.cjs`, the publisher name in `desktop/package.json` › `build.win.signtoolOptions.publisherName`, and the signer the bridge accepts in `desktop/windows/yardimci.cpp` › `kOwnSigners`.
- **Chrome extension:** the development ID derives from `public/manifest.json` › `key`; the extensions the desktop app recognizes are in `desktop/src/extensionBridge.ts`. If you distribute your own extension, both change.
- **Updates:** the release repository is `desktop/package.json` › `build.publish`; the signing key for Linux updates is in `desktop/src/linux/updateKeys.ts` (generate your own with `node scripts/yayin/linux-imza.mjs anahtar-uret --anahtar <path>`).

Your own build won't sync with the official app over iCloud or Google Drive. If you distribute your build to others, the name, logo, icons and bundle identifiers change too: [TRADEMARKS.md](TRADEMARKS.md).

### Google Drive clients
For Google Drive sync, enable the Google Drive API in your own Google Cloud project and request only the `drive.appdata` scope on the consent screen. Each platform uses its own client:

- **Desktop (Mac, Windows, Linux):** the client ID and secret aren't in the repository. The build reads them from the untracked `desktop/google-istemci.json` file (`{"id": "…", "secret": "…"}`; in `.gitignore`) or from the `CZ_GOOGLE_DESKTOP_ID` and `CZ_GOOGLE_DESKTOP_SECRET` environment variables. Without them, Drive sync doesn't appear on desktop. Create an OAuth client of the "Desktop app" type in Google Cloud.
- **iPhone:** a client of the iOS type (it has no secret); its ID and callback scheme are in `ios/App/Shared/GoogleDriveAuth.swift` › `clientId`, `callbackScheme`.
- **Android:** there's no client ID in the code: Google Play services match the app's package name and signature with the Android client in Google Cloud. Create an Android client with your package name and the SHA-1 of your signing certificate. A client carries a single SHA-1: each signing key needs its own client (the debug key; for the app installed from Play, Play App Signing's key). If they don't match, Google returns `DEVELOPER_ERROR`.

### Tests and development

```bash
npm run test:run                    # unit tests (hybrid seal and signature tests run with real ML-KEM-1024 and ML-DSA-87)
npx tsc                             # type check
npm run test:tarayici               # real-browser tests of the content script (headless Chromium)
npm --prefix desktop run typecheck  # desktop type check
npm run deneme                      # login pages for trying the extension by hand: http://deneme.localhost:4400
npm run desktop:dev                 # connects the desktop app to the dev server (first run BROWSER=none npm start in another terminal)
```

- Android: `cd android && ./gradlew testDebugUnitTest` (JDK 21). Swift package: `cd apple && swift test`.
- In the browser, `?profil=2` opens a second "device" with separate storage: pairing and sync between two tabs are tried with the real core. `?arayuz=macos`, `?arayuz=windows`, `?arayuz=ios` preview that platform's look.
- The website (pass.codeyzer.com) is a separate package: `npm --prefix site/pass.codeyzer.com ci`, then `npm run site`.

Details: [AGENTS.md](AGENTS.md) sections 9 and 10; which commands must pass before a PR is in [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Reporting a security issue

If you've found a vulnerability, **don't open a public issue or PR.** Report it the way [SECURITY.md](SECURITY.md) describes: GitHub's private vulnerability reporting (Security › Report a vulnerability) or support@codeyzer.com with "Security" in the subject line. Reports are answered within 7 days; no details are shared until a confirmed vulnerability is fixed and released. The contact details are also in the website's [security.txt](https://pass.codeyzer.com/.well-known/security.txt) (RFC 9116).

---

## FAQ

### What if I lose my device?
If it's locked, its vault won't open: the keys are in the device's secure storage, and the operating system unlocks them. On another device with the vault open, remove it from the Devices list: no new passwords go to it, and its boxes in iCloud and Google Drive are deleted. The passwords it has seen stay on it; change the passwords of your important accounts on their sites. Changes that never reached another device are lost with that device.

### What if I lose all my devices?
Since the vault lives only on your devices, without an encrypted backup the vault is gone too; we can't bring it back. Make an encrypted backup from Settings › Backup now and then and keep it on a USB drive; on your new device, choose "Restore from backup" on the first screen.

### There's no master password?
No. Each device generates its own keys and keeps them in the operating system's secure storage; the vault is unlocked by Face ID, Touch ID, a fingerprint, Windows Hello or your device's password. There's no single master password to forget or leak. The trade-off: your device's lock becomes the vault's key. Keep your device password strong and don't share it.

### Does the Chrome extension store my passwords?
No. The extension doesn't hold the vault; it connects to the app on the same computer with a one-time confirmation (the same 6-digit code on both screens) and asks for a password only for the account you choose, at that moment. If the app is closed, the extension can't show accounts; if the vault is locked, it has it unlocked with the computer's own authentication.

### What if my iCloud or Google account is compromised?
Your vault isn't there; the cloud holds only sealed letters waiting for their recipient. Whoever gets into your account can't read them, your devices reject any fake letter they leave, and they can't add a device to your vault: a new device joins only via the QR code and with your confirmation. They can delete the letters or fill the box; that only delays things, and the changes complete at the latest when your devices meet on the same network.

### Doesn't open code weaken the vault?
No. The algorithms used are already well-known standards (AES-256-GCM, ECDH, ECDSA, ML-KEM, ML-DSA, HKDF, PBKDF2); the vault is protected by the key on your device, not by keeping the algorithm secret. Reading the code doesn't reveal the key. The real risk is coding mistakes, and more eyes find those sooner.

### What if Codeyzer shuts down?
The app doesn't need us to work: your vault stays on your devices and in your encrypted backup, and your devices sync on the same network without us. Each version can also be used under the Apache 2.0 license two years after its release. Without us the app would get no more updates, but your items stay in your hands: the app saves the MIT-licensed [backup opener](yedek-acici/) next to your backup, so you can open the encrypted backup without the app and see your items.

### Has it been independently audited?
No, and we don't promise one. What you can check yourself: the cryptography comes from the platform (WebCrypto, and Apple's CryptoKit for ML-KEM and ML-DSA on iPhone), not from a library of ours; the sync protocol, the storage and backup formats are documented in this repository; the tests run against them; and the [security page](https://pass.codeyzer.com/en/security/) lists what it doesn't protect against. If you find a problem, [SECURITY.md](SECURITY.md) explains how to report it.

### Who makes it?
One developer, Oğuz Tanrıkulu, under the Codeyzer name (the same person makes Codeyzer Screen). There's no company behind it and no investor to answer to.

### How does it make money?
Today it doesn't: we're in early access and the apps are free. The plan is to sell the ready-made, signed and updated app, not your data and not the code. When the full version comes out, some features will be paid; for everyone who set up their vault during early access, they all stay free. Access to your items and the encrypted backup won't be restricted in any version, and there are no ads or analytics.

### Can I import from another password manager?
No. Only two-factor codes can be moved, from Google Authenticator. Your passwords come into the vault as the app offers to save them when you sign in (in apps, in Chrome on Android and with the Chrome extension on a computer).

### Are the store packages built from this code?
They're built from the tagged commit of each release, but the builds aren't reproducible yet, so you can't verify that byte for byte. What you can verify is the signature: Mac apps are signed with Developer ID (Team ID `4JNG5348BY`) and notarized by Apple; the Android package on AppGallery is signed with the certificate `CN=Codeyzer Pass, O=Codeyzer, C=TR` (SHA-256 `7bd93809f5bcfbceb20e9f19191f6fbe76a216efabfc66b6a8ddd3f4c052a7e8`); Windows apps are signed with an individual-validated code signing certificate; Linux packages come with an update list signed with Ed25519, and the app checks that signature (its public key is in the code) before installing an update. Or [build it yourself](#building-it-yourself).

### Why does the repository's history start with a single commit?
The code began as a different, server-based version (v3) in a private repository; its history includes that server's code and configuration. The public repository starts from one clean commit of the serverless version, scanned for secrets.

### Why Electron on the desktop?
One engine (Chromium) on Mac, Windows and Linux: the core's WebCrypto use, including ML-KEM and ML-DSA, runs the same everywhere. The cost is size: the Mac app is about 290 MB installed. We considered Tauri; the reasoning is in `dokumanlar/MASAUSTU_UYGULAMASI.md` (in Turkish).

### Is there a Firefox or Safari extension?
Not yet. The extension works in Chromium-based browsers (Chrome, Edge, Brave, Opera); Firefox needs a separate adaptation. On a Mac, Safari and other apps are filled by the system's own autofill from the Mac app.

---

## Contributing

Contributions are welcome. Before opening a PR, read the standard in [CONTRIBUTING.md](CONTRIBUTING.md), and have your AI assistant read it too. For a large change (a new feature, architecture or the sync protocol, storage, letter and envelope formats, a new dependency, a new platform), open an issue first and wait for approval. PRs go to the `dev` branch. Issues and PRs may be written in Turkish or English; text that goes into the repository (UI, code comments, documents) is Turkish. The contributor license agreement ([CLA.md](CLA.md)) is accepted with the first PR.

---

## License

The source code is available, but we don't call it "open source": the license, [FSL-1.1-ALv2](LICENSE.md) (Functional Source License), isn't an OSI-approved open source license. You can read and audit the code, build and modify it for your own use, and send fixes. Competing commercial use (copying and selling it, or offering it in a commercial product or service) isn't allowed. Each version can also be used under the Apache 2.0 license two years after its release. The backup opener ([yedek-acici/](yedek-acici/)) is separate and MIT-licensed: you're free to copy and distribute it.

The names "Codeyzer" and "Codeyzer Pass", the logo and the app icons aren't covered by the license: [TRADEMARKS.md](TRADEMARKS.md). If you distribute your build to others, change the name, logo, icons and bundle identifiers.

---

## Contact

support@codeyzer.com · [pass.codeyzer.com](https://pass.codeyzer.com)

---

## Türkçe

[English](#codeyzer-pass) · Türkçe

**Codeyzer Pass**

**Sunucusuz parola yöneticisi.** Parolaların sadece senin cihazlarında.

[![Lisans: FSL-1.1-ALv2](https://img.shields.io/badge/Lisans-FSL--1.1--ALv2-blue.svg)](LICENSE.md)

Codeyzer Pass'in bir sunucusu yok. Kasan bizim bir sunucumuzda değil, yalnızca senin cihazlarında, şifreli durur. Cihazların aynı ağda birbirini bulur ve uçtan uca şifreli eşitlenir; evden uzaktayken değişiklikler, alıcı cihaza mühürlü mektuplar olarak kendi iCloud'undaki ya da Google Drive'ındaki gizli bir kutudan geçer. Uygulama hesap açtırmaz, ana parola istemez.

> Bizde olmayan bir şey bizden çalınamaz.

Tanıtım: [pass.codeyzer.com](https://pass.codeyzer.com) · [Gizlilik politikası](https://pass.codeyzer.com/tr/gizlilik/) · [Güvenlik: neye karşı korur, neye karşı korumaz](https://pass.codeyzer.com/tr/guvenlik/)

Zor sorular (denetlendi mi, kim yapıyor, nasıl para kazanıyor, paketleri doğrulayabilir miyim): [SSS](#sss)

---

### Platformlar

| Platform | Sürüm | Kasayı açan |
|---|---|---|
| iPhone ve iPad | iOS ve iPadOS 17 ve sonrası | Face ID, Touch ID ya da cihaz parolası |
| Android | Android 8 ve sonrası | Güçlü biyometri (parmak izi gibi) ya da ekran kilidi |
| Mac | macOS 13 ve sonrası, Apple silikon işlemcili Mac | Touch ID, Apple Watch ya da Mac'in parolası |
| Windows | Windows 10 ve 11 (x64) | Windows Hello: yüz, parmak izi ya da PIN |
| Linux | x64, `.deb` ve `.rpm`; Ubuntu 24.04, Debian 12, Fedora 40 ve sonraki sürümler (Ubuntu 26.04 ve Fedora 44'te denendi) | Masaüstünün yetki penceresi (polkit): hesabının parolası, kuruluysa parmak izi |
| Chrome eklentisi | Mac'te ve Windows'ta Chrome, Edge, Brave ve Opera; Linux'ta Chrome, Edge, Brave ve Chromium'un dağıtım paketleri (Snap ve Flatpak değil) | Kasa bilgisayardaki uygulamadadır, kilidini o açar |

Arayüz Türkçe ve İngilizce.

---

### Özellikler

#### Ana parola yok
Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar. Kasayı cihazın kendi doğrulaması açar (yukarıdaki tablo); biyometri şart değil, yoksa cihaz parolası yeter. Doğrulamayı işletim sistemi yapar, biyometrik veri uygulamaya gelmez. Kilidi açacak doğrulama cihazda kurulu değilse (Windows'ta Windows Hello'nun PIN'i; Linux'ta polkit kuralı ya da masaüstünün anahtarlığı) kasa kurulmaz, uygulama ne yapılacağını söyler.

#### Otomatik doldurma

| Nerede | Nasıl |
|---|---|
| iPhone ve iPad | Sistemin otomatik doldurma sağlayıcısı: Safari'de ve uygulamalarda parola ve geçiş anahtarı, iOS 18 ve sonrasında doğrulama kodu. Ayarlar › Genel › Otomatik Doldurma ve Parolalar › Codeyzer Pass. |
| Android | Sistemin otomatik doldurma hizmeti: uygulamalarda ve tarayıcılarda parola; girdiğin yeni parolayı kaydetmeyi önerir. Chrome'da "Başka bir hizmet kullanarak otomatik doldur" seçili olmalı (uygulama Ayarlar › İzinler'de gösterir). |
| Mac | Otomatik doldurma uzantısı: Safari'de ve uygulamalarda parola, macOS 15 ve sonrasında doğrulama kodu. Sistem Ayarları › Genel › Otomatik Doldurma ve Parolalar (macOS 13'te Gizlilik ve Güvenlik › Uzantılar). |
| Chrome eklentisi (Mac, Windows, Linux) | Giriş alanının altında sitenin hesapları, kod alanında doğrulama kodu, çok adımlı girişte parola adımı; girişten sonra yeni parolayı kaydetmeyi ya da değişeni güncellemeyi önerir (güncelleme 5 dakika içinde geri alınabilir). |
| Linux | Tarayıcıda Chrome eklentisiyle; diğer uygulamalarda parola uygulamadan kopyalanır. |

Hesaplar kaydın sitesine (kayıt edilebilir alan adına) göre önerilir: adresi farklı bir sahte sayfada hesabın önerilmez, aramadan başka bir sitenin hesabını seçersen doldurmadan önce sorulur. Chrome eklentisinde ve Android'de şifrelenmemiş (http) bir sayfada da önce sorulur. Sistemin öneri listesine site ve kullanıcı adı yazılır, parola yazılmaz; parola yalnız seçtiğin hesap için verilir.

#### Doğrulama kodları
- Kod hesabın kaydında durur: kayıtla eşitlenir ve şifreli yedeğe girer. Yalnız kodu olan kayıt da olur. TOTP (RFC 6238; SHA-1, SHA-256, SHA-512; 6–8 hane); sayaç tabanlı kodlar (HOTP) desteklenmez.
- Ekleme: QR kodunu telefonla okutarak, kurulum anahtarını ya da `otpauth://` bağlantısını yapıştırarak. Mac'te ve iPhone'da sistem ayarında doğrulama kodları için Codeyzer Pass seçilirse sitenin kurulum QR'ı doğrudan uygulamada açılır.
- Google Authenticator'dan toplu aktarma: uygulamanın "Hesapları aktar" QR'ları telefonda kamerayla, ekran görüntüsünden ya da bağlantı yapıştırılarak okunur; her hesabın hangi kayda bağlanacağını sen seçersin. Bilgisayar uygulaması kamera kullanmaz, QR okumaz: aktarmayı telefonunda yaparsın, kodlar eşitlemeyle bilgisayara da gelir.
- Kodlar ekranı bütün kodları canlı gösterir; dokununca kopyalanır, parola gibi Ayarlar'daki "Panoyu temizle" süresinin sonunda panodan silinir. Kodu Chrome eklentisi, iPhone (iOS 18 ve sonrası) ve Mac (macOS 15 ve sonrası) doldurur; Android'in otomatik doldurması kod alanını henüz doldurmaz.
- Kodun anahtarı eklentiye ve sayfaya gitmez: eklenti yalnız o anki kodu alır.

#### Geçiş anahtarları (passkey)
- iPhone'da ve iPad'de Codeyzer Pass geçiş anahtarı sağlayıcısıdır: Safari'de ve uygulamalarda geçiş anahtarı oluşturur, onunla giriş yapar. Anahtar (ES256, ECDSA P-256) kaydın gizli kısmında durur, kayıtla diğer cihazlara eşitlenir ve şifreli yedeğe girer.
- Mac'te, Windows'ta ve Android'de sistemin sağlayıcısı olarak henüz yok; anahtar orada kayıtta görünür. Chrome eklentisi sağlayıcı değildir: bilgisayardaki Chrome'da, Chrome'un başka bir cihazdaki geçiş anahtarını kullanma seçeneğiyle QR okutup iPhone'daki anahtarla giriş yapabilirsin.
- Özel anahtar eklentiye, sayfaya ve listelere gitmez.

#### Eşitleme
- **Aynı ağda:** cihazlar birbirini mDNS (Bonjour, `_codeyzer._tcp`) ile bulur ve doğrudan bağlanır; internet gerekmez. Uygulama ilana cihazın adını, kimliğini ya da anahtarını koymaz: ilanın adı 10 dakikada bir değişir, etiketlerini yalnız eşleşmiş cihazlar tanır. İlanın gösterdiği ağ adını işletim sistemi verir; Mac'te bu çoğunlukla bilgisayarın adıdır.
- **Evden uzakta, Apple cihazlarında iCloud:** mektup kendi iCloud alanındaki gizli kutuda bekler, alıcı aldığında silinir; yeni mektubu iCloud'un sessiz bildirimi haber verir. Ayarlar › Eşitleme › "iCloud ile her yerden eşitle" (varsayılan açık).
- **Evden uzakta, isteğe bağlı Google Drive:** Android'de, Windows'ta ve Linux'ta iCloud'un yerini tutar; Mac'te ve iPhone'da da açılabilir, iCloud'u olmayan cihazlarla ortak bulut olsun diye. Ayarlar › Eşitleme › "Google Drive ile her yerden eşitle" (varsayılan kapalı). İzin yalnız `drive.appdata`: uygulama Drive'ındaki diğer dosyaları göremez. Bütün cihazlar aynı Google hesabıyla bağlanır. Bildirim gönderecek bir sunucumuz olmadığı için kutuya aralıkla bakılır. Google Play hizmetleri olmayan Android cihazda (Huawei) yok.
- **Kasa kilitliyken de:** değişiklik, kasa açıkken her cihaz için ayrı mühürlenip bekletilir. Kilitli cihaz mektupları açmadan alır, kasa açılınca işler. iPhone'da otomatik doldurma listesi açılınca bekleyen mektuplar o an çekilir; Android'de uygulama kapalıyken arka plan işi (en sık 15 dakikada bir) aynı ağdan ve Drive'dan alır. Ağ için gereken anahtarlar kasa anahtarı değildir, hiçbir mektubu açamaz.
- **Çakışmalar:** her kayıtta son değişiklik kazanır (hibrit mantıksal saat, HLC); silinen kayıt eski bir kopyadan geri gelmez.
- **Göstergeler:** kayıtta "N cihazda eşitlendi" ya da değişikliğin nerede beklediği; Cihazlar ekranında her cihazın durumu.

#### Şifreli yedek
- Ayarlar › Yedekleme › "Şifreli yedek oluştur": kasanın tamamı (parolalar, doğrulama kodları, geçiş anahtarları) seçtiğin parolayla şifrelenmiş tek bir dosyaya yazılır; yerini sen seçersin. Amaç USB bellek gibi elde duran bir yer: koruma parolanın gücü kadar olduğu için buluta yükleme, e-postayla gönderme. Kasa açıkken de kimliğin yeniden sorulur.
- Parola en az 14 karakter; güç göstergesi "Güçlü" diyorsa 10. Parolayı unutan yedeği açamaz, biz de açamayız.
- Geri yükleme: kasa açıkken Ayarlar › Yedekleme › "Yedekten geri yükle" (yedek kasaya katılır; önce neyin değişeceği gösterilir), bütün cihazların kaybolduysa yeni cihazın ilk ekranındaki "Yedekten geri yükle".
- Biçim belgeli (PBKDF2-SHA-256 ve AES-256-GCM; [YEDEK_VE_KURTARMA.md](dokumanlar/YEDEK_VE_KURTARMA.md) 3.13).
- Uygulama olmadan açmak için [yedek açıcı](yedek-acici/): MIT lisanslı tek bir HTML dosyası. Uygulama onu yedeğin yanına kaydeder: yedekten sonra **Açıcıyı da kaydet**, ya da istediğin zaman Ayarlar › Yedekleme › **Yedek açıcıyı kaydet**. Tarayıcıda çalışır, ağa hiçbir istek atmaz (kendi içerik güvenliği politikası bunu tarayıcıya da dayatır), kaydedilip çevrimdışı açılır. Yalnız görüntüler: kayıtları, parolayı ve o anki doğrulama kodunu ekranda gösterir; dışa aktarma yoktur, dosyaya ya da panoya bir şey yazmaz.
- Chrome eklentisinde yok (kasa bilgisayardaki uygulamadadır). Kurtarma anahtarıyla bulut yedeği henüz yok.

#### Cihaz ekleme ve çıkarma
- **Ekleme:** kasası açık cihazda Cihazlar › Yeni cihaz ekle; yeni cihaz QR'ı okur, iki ekranda aynı 6 haneli güvenlik kodu onaylanır. Bilgisayar katılırken QR'ı bilgisayar gösterir, kasası açık telefon okur: bilgisayar kamera kullanmaz, iki bilgisayarı eşleştirmek için araya telefon girer. Hesap, IP adresi ya da parola girilmez. Cihaz eklemek kasa açıkken de kimliğini yeniden sorar; listeye giren her cihaz bütün cihazlarında bildirilir.
- **Çıkarma:** Cihazlar › cihaz › Listeden çıkar. Çıkarılan cihaza yeni parola gitmez, iCloud'daki ve Google Drive'daki kutusu silinir. Gördüğü parolalar onda kalır: önemli hesaplarının parolalarını sitelerde değiştir. Pencere o cihaz üzerinden katılmış cihazları da gösterir, istersen birlikte çıkarırsın.
- **Bu cihazdaki kasayı silmek:** Ayarlar › Bu cihaz › "Bu cihazdaki kasayı sil" kasayı yalnız o cihazdan siler, diğer cihazlarına dokunmaz.

#### Diğer
- Parola üretici ve parola gücü göstergesi.
- Otomatik kilit: seçtiğin süre boyunca işlem yapılmayınca; Mac'te ve Windows'ta ekran kilitlenince ya da bilgisayar uykuya geçince de. Masaüstü uygulaması menü çubuğunda, bildirim alanında ya da sistem tepsisinde çalışır; pencereyi kapatmak kasayı kilitlemez.
- Pano: kopyalanan parola seçtiğin sürenin sonunda ve kasa kilitlenince silinir. Apple cihazlarında yalnız o cihazın panosunda kalır, diğer Apple cihazlarına geçmez; Windows'ta pano geçmişine ve bulut panosuna gitmez; Android'de gizli olarak işaretlenir. Linux'ta bu işaret yok: masaüstünün pano geçmişi parolayı saklayabilir.
- Android'de ekran görüntüsü ve ekran kaydı varsayılan olarak engellidir (Ayarlar › Güvenlik › "Ekran görüntüsüne izin ver"); iPhone'da uygulama değiştiricide kasa görünmez.
- Masaüstü güncellemeleri: Mac, Windows ve Linux uygulaması yeni sürümü bu deponun GitHub Releases'ından alır. Yeni sürüm notlarıyla bildirilir, yalnız sen isteyince iner, yeniden başlatınca ya da çıkışta kurulur. İmzası tutmayan güncelleme kurulmaz: Mac'te Developer ID ve notarizasyon, Windows'ta kod imzalama sertifikası, Linux'ta kendi Ed25519 imzamız denetlenir. Kendiliğinden denetim Ayarlar › Hakkında'dan kapatılabilir.
- Telefon ve tablet güncellemeleri: güncellemeyi mağaza kurar. iPhone, iPad ve Android uygulaması yalnız yeni sürüm var mı diye bakar: bu deponun son GitHub sürümünden her mağazada yayındaki sürümü yazan küçük bir dosyayı (`surumler.json`, yalnız sürüm numaraları) açılışta ve uygulamaya dönünce, en çok 12 saatte bir okur. Daha yenisi varsa "Güncelle" uygulamanın kendi mağazasındaki sayfasını açar (App Store, Google Play ya da AppGallery). Başka yerden kurulan Android uygulaması denetlemez. Kendiliğinden denetim Ayarlar › Hakkında'dan kapatılabilir.

---

### Nasıl çalışır

#### Kim neyi görebilir

| Kim | Ne görebilir |
|---|---|
| Biz | Kasandan ve uygulamayı nasıl kullandığından hiçbir şey. Hesap, analitik ya da çökme raporu yok; bize yalnızca bilgisayardaki uygulamadan kendi isteğinle gönderdiğin geri bildirim ulaşır (Ayarlar › Destek): yazdığın metin, eklediysen e-posta adresin ve ekran görüntün. |
| Apple, iCloud ile eşitleme açıksa | Hangi cihazının kutusuna ne zaman, ne boyutta mühürlü bir mektup bırakıldığını. Mektubun içini değil. |
| Google, Google Drive'ı bağladıysan | Drive'ındaki gizli uygulama klasöründe hangi cihazının kutusuna ne zaman, ne boyutta mühürlü bir mektup bırakıldığını. Mektubun içini değil. |
| GitHub, Mac, Windows, Linux, iPhone, iPad ve Android uygulamasında | Güncellemeye bakılırken IP adresini ve istenen dosyayı (masaüstünde platform ve sürüm; telefonda ve tablette mağazadaki sürümleri yazan dosya). Kasandan ve uygulamayı nasıl kullandığından hiçbir şey; istekte hesap, çerez ya da cihaza özgü bir kimlik yoktur. Kendiliğinden denetimi Ayarlar › Hakkında'dan kapatabilirsin. |
| Aynı ağdaki biri (ör. kafenin Wi-Fi'ı) | Ağda bir Codeyzer Pass cihazı olduğunu ve iki cihazın konuştuğunu; aynı etiketi ilan eden iki cihazın eşleşmiş olduğunu; ilan, işletim sisteminin cihaza verdiği ağ adını gösterir (Mac'te çoğunlukla cihazın adı). Cihazının kimliğini, kaç cihazın olduğunu ve konuşulanı değil. |
| Kayıtlarındaki siteler | Simgelerini göstermek için sitenin kendisinden yapılan istekte IP adresini, her site ziyaretinde olduğu gibi. Chrome eklentisi bu isteği yapmaz. Ayarlar › Genel › "Site simgelerini göster"i kapatırsan o cihazdan hiçbir siteye istek gitmez. |

#### Nerede ne durur

| Ne | Nerede |
|---|---|
| Kayıtların açık hali | Yalnız kasa açıkken o cihazın belleğinde; kasa kilitlenince bırakılır. Diske hiçbir zaman açık metin yazılmaz. |
| Kasa | Her cihazın kendi diskinde, o cihazın kendi anahtarıyla şifreli (AES-256-GCM). Bütün cihazların paylaştığı ortak bir kasa anahtarı yok: bir cihazın anahtarı ele geçse diğerlerininki etkilenmez. |
| Cihaz anahtarları | İşletim sisteminin güvenli deposunda: iPhone'da Anahtar Zinciri (yalnız bu cihazda, doğrulamaya bağlı), Mac'te güvenlik çipi (Secure Enclave), Android'de Keystore, Windows'ta Windows Hello'nun TPM'deki anahtarı, Linux'ta masaüstünün anahtarlığı (GNOME Anahtarlığı ya da KWallet); Linux'ta kasanın anahtarı ayrıca `systemd-creds` ile bilgisayara (varsa TPM'e) mühürlüdür, mührü polkit'in sorduğu yardımcı açar. |
| Ana parola | Yok. |
| iCloud ve Google Drive | Kasa değil; yalnız alıcısı alana kadar bekleyen mühürlü mektuplar. |
| Sistemin otomatik doldurma önerileri | Site ve kullanıcı adı, parola değil: iPhone'da ve Mac'te sistemin öneri deposunda, Android'de kilit açılmadan okunabilen şifreli dosyada. Kullanıcı adları kasa kilitliyken de önerilir. |
| Chrome eklentisi | Kasa değil; yalnız bilgisayardaki uygulamayla eşleşmenin anahtarı ve "bu sitede sorma" listesi. |

#### Eşitleme akışı

```
┌────────────────────────┐                           ┌────────────────────────┐
│   Kasası açık cihaz    │                           │       Yeni cihaz       │
│       (ör. Mac)        │                           │      (ör. iPhone)      │
├────────────────────────┤                           ├────────────────────────┤
│ Kasa kendi anahtarıyla │                           │ Kasa kendi anahtarıyla │
│ şifreli (AES-256-GCM)  │                           │ şifreli (AES-256-GCM)  │
│                        │                           │                        │
│ QR: açık anahtarlar,   │   1. QR ile eşleşme       │ QR'ı okur, Mac'in      │
│ tek kullanımlık sır    │ ─────────────────────────▶│ anahtarına güvenir     │
│                        │   iki ekranda aynı        │                        │
│ Güvenlik kodunu onayla │   güvenlik kodu           │ Aynı kodu gösterir     │
│                        │                           │                        │
│ mDNS ilanı: değişen ad │   2. Aynı ağda bulma      │ mDNS ilanı: değişen ad │
│ ve yalnız eşlerin      │ ◀────────────────────────▶│ ve yalnız eşlerin      │
│ tanıdığı etiketler     │                           │ tanıdığı etiketler     │
│                        │                           │                        │
│ Değişikliği alıcıya    │   3. Mühürlü mektup       │ Yalnız kendi özel      │
│ mühürler               │ ─────────────────────────▶│ anahtarıyla açar,      │
│                        │  ECDH P-256 + ML-KEM-1024 │ göndereni doğrular     │
│                        │   ML-DSA-87 imzası        │                        │
│                        │   AES-256-GCM             │                        │
└────────────────────────┘                           └────────────────────────┘
```

- **Mühür:** her mektup alıcı cihazın açık anahtarına, her seferinde yeni bir geçici anahtarla mühürlenir; mektubu yalnız alıcı açar. Gönderen, kendi anahtarıyla alıcınınki arasındaki ikinci bir ECDH'yle doğrulanır: başka bir cihaz gönderen adına mektup üretemez. Zarfın üzerinde cihaz kimliği, adı ya da anahtarı yoktur; yakalanıp yeniden gönderilen mesaj reddedilir.
- **Karma mühür:** iki cihaz da destekliyorsa ECDH P-256'nın yanına kuantuma dayanıklı ML-KEM-1024 eklenir; ikisi birden kırılmadıkça mektup açılmaz. Bugün kopyalanan bir mektup, ECDH ileride kuantum bilgisayarla kırılsa da ML-KEM kırılmadıkça açılmaz. Desteklemeyen cihazla bugünkü mühür (ECDH P-256) kullanılır.
- **Karma imza:** destekleyen cihaz her mektubunu ve cihaz listesindeki her işlemini klasik doğrulamanın (ECDH, ECDSA P-256) yanında kuantuma dayanıklı ML-DSA-87 ile de imzalar. Anahtarını bilen cihaz imzası olmayan ya da tutmayan mektubu ve işlemi reddeder: imzayı silmek klasik doğrulamaya düşürmez, anahtar kaldırılamaz ve değiştirilemez. Desteklemeyen cihazla klasik imzayla konuşulur.
- **Güvenilen cihazlar** imzalı bir listededir (ECDSA P-256 ve destekleyen cihazda ML-DSA-87): listeye yalnız QR'la eşleşen ya da listedeki bir cihazın eklediği cihaz girer; listeden çıkarılan cihazın mektupları reddedilir.
- **Evden uzakta** aynı mektup, alıcı aynı ağda değilse iCloud'daki ya da Google Drive'daki gizli kutusuna bırakılır; önce yerel ağ denenir.

#### Kriptografi

| Algoritma | Kullanım |
|---|---|
| **AES-256-GCM** | Cihazdaki kasa (kayıt kimliği, zaman damgası ve silme işareti şifreli içeriğe bağlı), mektupların ve yedek dosyasının içeriği |
| **ECDH P-256** | Alıcıya mühür (her mektupta yeni geçici anahtar), gönderenin doğrulanması, eşleşmiş iki cihazın keşif anahtarı |
| **ML-KEM-1024** (FIPS 203) | Karma mühür, ECDH P-256'yla birlikte; NIST'in en yüksek güvenlik kategorisi (5). Masaüstünde ve Android'de (Android System WebView 156 ve sonrası) WebCrypto'yla; iPhone'da ve iPad'de iOS 26 ve sonrasında Apple'ın CryptoKit'iyle |
| **ML-DSA-87** (FIPS 204) | Karma imza, klasik imzanın yanında: her mektubun göndereni ve cihaz listesinin her işlemi; NIST'in en yüksek güvenlik kategorisi (5). Anahtar kasa anahtarından türer, cihazdan çıkmaz. Platformlar ML-KEM'deki gibi |
| **ECDSA P-256** | İmzalı cihaz listesi (cihaz ekleme ve çıkarma, cihaz adının, ML-KEM ve ML-DSA anahtarlarının duyurulması); geçiş anahtarları (ES256) |
| **HKDF-SHA-256, HMAC-SHA-256** | Anahtar türetme, ilandaki keşif etiketleri, eşleştirmede QR'daki sırrı bildiğinin kanıtı |
| **SHA-256** | Cihaz kimliği, güvenlik kodu, eşitlemenin kısa özeti |
| **PBKDF2-SHA-256** | Yedek parolasından anahtar: 16 bayt rastgele tuz; tur sayısı yedeği alan cihazda türetme yaklaşık bir saniye sürecek şekilde ölçülür (en az 600 000, en çok 5 milyon) ve dosyaya yazılır. Parola NFC'ye getirilir. |

Her şifrelemede yeni, rastgele bir IV kullanılır: aynı parolayı iki kez kaydetsen de şifreli çıktılar farklı olur. Çekirdek (`src/core/`) yalnız WebCrypto'yu kullanır; uygulamada üçüncü taraf kripto kütüphanesi yoktur. Arayüzün dışında çalışan yerel parçalar (telefonların otomatik doldurması, arka planda mektup alan işler, iPhone'da ML-KEM ve ML-DSA) işletim sisteminin kendi kütüphanesini kullanır: Apple'da CryptoKit, Android'de `javax.crypto`.

#### Neye karşı korumaz
Hiçbir yazılım her şeye karşı korumaz. Bilinen sınırlar (kısmen korunanlarla birlikte ayrıntısı [güvenlik sayfasında](https://pass.codeyzer.com/tr/guvenlik/)):

- **Kilidi açık, ele geçirilmiş cihaz:** kasa açıkken kayıtlar o cihazın belleğindedir; bunu hiçbir tasarım koruyamaz.
- **Cihaz ve kilidi birlikte:** cihazını parolasıyla birlikte ele geçiren kasayı da açar. Cihaz parolan güçlü olsun.
- **Bütün cihazların kaybı:** şifreli yedeğin yoksa kasa da gider; biz geri getiremeyiz.
- **Oltalama:** parolayı sahte bir sayfaya elle yapıştırırsan ya da yazarsan bunu engelleyemeyiz; doğrulama kodları da sahte sayfaya yazılabilir.
- **Bilgisayarında senin hesabınla çalışan zararlı program:** açık kasadan parola isteyebilir, kasanın doğrulama penceresini açtırabilir (Windows'ta kendi metniyle, Linux'ta metnini değiştiremeden). Kasa kilitliyken anahtarı sorusuz alamaz.
- **Kuantuma dayanıklı olmayan cihaz:** ML-KEM ve ML-DSA'yı desteklemeyen bir cihazla (iOS 26'dan eski iPhone, güncellenmemiş Android System WebView, eski uygulama sürümü) yazışma klasik mühür ve imzayla gider; o cihaz da kuantum bilgisayarı olan etkin bir saldırgana karşı klasik kadar korunur.
- **Geçiş anı:** cihaz ML-DSA anahtarını ilk duyurduğunda ve yeni cihaz kasaya katıldığında anahtarlar klasik imzayla korunan bir yoldan öğrenilir: tam o anda araya giren, kuantum bilgisayarı olan etkin bir saldırgana karşı koruma klasiktir.
- **İleri gizlilik:** bir cihazın özel anahtarı ele geçirilirse o cihaza gönderilmiş eski mektuplar da açılabilir.
- **Yedek dosyası:** koruması yedek parolasının gücü kadardır.

---

### Kendin doğrula

#### Ağ trafiği
Codeyzer Pass yalnızca şunlara bağlanır, başka hiçbir adrese istek göndermez:

- **Eşleşmiş cihazların**, aynı yerel ağda.
- **Apple iCloud**, Apple cihazlarında, iCloud ile eşitleme açıksa.
- **Google** (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), yalnızca Google Drive'ı bağladıysan.
- **GitHub** (`api.github.com`, `github.com` ve dosyalar için `release-assets.githubusercontent.com`), güncellemeler için. Mac, Windows ve Linux uygulamasında açılışta ve 6 saatte bir sürüm listesine bakılır, yeni sürüm yalnızca sen istersen alınır. iPhone, iPad ve Android uygulamasında açılışta ve uygulamaya dönünce, en çok 12 saatte bir, her mağazada yayındaki sürümü yazan küçük bir dosya okunur (yalnızca `github.com` ve `release-assets.githubusercontent.com`; dosyada sürüm numaralarından başka bir şey yoktur); güncellemeyi mağaza kurar. Google Play ya da AppGallery dışından kurulan Android uygulaması hiç denetlemez. Ayarlar › Hakkında › "Güncellemeleri kendiliğinden denetle" kapalıyken yalnızca sen denetleyince bağlanır. GitHub her istekte olduğu gibi IP adresini ve istenen dosyayı (masaüstünde platform ve sürüm) görür; istekte hesap, çerez ya da cihaza özgü bir kimlik yoktur, kasandan hiçbir şey gitmez.
- **Kayıtlarındaki siteler**, simgelerini göstermek için. Simge aracı bir servisten değil, doğrudan sitenin kendisinden alınır: yalnızca sitenin ana sayfası ve simge dosyası istenir; adresin yolu ve sorgusu ya da çerez gönderilmez, yalnızca herkese açık adreslere gidilir. Her site ziyaretinde olduğu gibi site IP adresini görür. Chrome eklentisi bu istekleri yapmaz, simgeyi Chrome'un kendi önbelleğinden alır. Ayarlar › Genel › "Site simgelerini göster" kapalıyken bu istekler o cihazdan hiç gitmez (ayar her cihazda ayrıdır; kapatınca o cihazdaki simgeler silinir, kayıtlarda baş harf görünür).
- **Codeyzer'ın geri bildirim sunucusu** (`feedback.codeyzer.com`), yalnızca Mac, Windows ya da Linux uygulamasından bir geri bildirim gönderdiğinde (Ayarlar › Destek › "Geri bildirim gönder"). Başka hiçbir zaman bu adrese bağlanılmaz.

Telemetri, analitik ya da başka bir servis yoktur. Bunu bir ağ izleme aracıyla (Little Snitch ya da LuLu gibi) kendin de görebilirsin. Chrome eklentisi internete bağlanmaz: yalnızca aynı bilgisayardaki Codeyzer Pass uygulamasıyla, Chrome'un yerel mesajlaşmasıyla (native messaging) konuşur.

Bu liste gizlilik politikasındakiyle aynıdır ([Uygulamanın bağlandığı adresler](https://pass.codeyzer.com/tr/gizlilik/#connections)). Uygulama yeni bir adrese bağlanacaksa önce politika güncellenir.

#### Kaynak kodu

| Nerede | Ne |
|---|---|
| `src/core/crypto/` | Cihaz kimliği, cihazdaki şifreleme (`LocalCipher.ts`), mühürlü zarf ve karma mühür (`envelope.ts`, `kem.ts`) |
| `src/core/sync/` | Eşitleme protokolü ve tekrar koruması (`SyncEngine.ts`), imzalı cihaz listesi (`DeviceRegistry.ts`) |
| `src/core/discovery.ts` | Cihazı tanıtmayan mDNS ilanı |
| `src/core/pairing.ts` | QR ile eşleştirme ve güvenlik kodu |
| `src/core/post.ts` | Kasa kilitliyken eşitleme (posta) |
| `src/core/backup.ts` | Şifreli yedek dosyası |
| `yedek-acici/yedek-acici.html` | Yedeği uygulama olmadan açan sayfa (MIT, ağsız, tek dosya) |
| `src/app/VaultApp.ts` | Kasanın kurulması, açılması, kilitlenmesi; ne nerede saklanıyor |
| `src/app/extensionGateway.ts`, `desktop/src/extensionBridge.ts` | Chrome eklentisinin istekleri ve köprüsü |
| `src/contentScript/` | Eklentinin sayfadaki betiği: alan bulma, doldurma, kaydetme önerisi |
| `ios/App/AutoFillExtension/`, `apple/Sources/CodeyzerKasa/` | iPhone'un otomatik doldurma uzantısı: kasayı çözme, doğrulama kodu, geçiş anahtarı |
| `desktop/mac/doldurma/` | Mac'in otomatik doldurma uzantısı |
| `android/app/src/main/java/com/codeyzer/pass/autofill/` | Android'in otomatik doldurma hizmeti |
| `dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md` | Ayrıntılı mimari ve tehdit modeli |
| `AGENTS.md` | Projenin kuralları ve bütün belgelerin haritası |

#### Disk
Kasanın deposunda kayıtlar ve cihaz listesi kasa anahtarıyla şifrelidir: site adı, kullanıcı adı ya da parola açık metin olarak yer almaz. Açıkta yalnız eşitlemenin özeti için kayıt kimliği, son değişikliğin zaman damgası ve silme işareti durur; bunlar şifreli içeriğe bağlıdır, değiştirilen kayıt açılmaz. Bekleyen mektuplar alıcı cihaza mühürlüdür. Anahtarlar işletim sisteminin güvenli deposundadır.

---

### Kendin derlersen

#### Gerekenler
- Node.js 24.7 ve sonrası. Bağımlılıklar: `npm ci`; masaüstü için ayrıca `npm --prefix desktop ci`.
- Mac: Xcode ve Apple geliştirici hesabı. Windows: Visual Studio'nun C++ iş yükü ve Windows SDK. Linux: C derleyicisi (`cc`), `.rpm` için `rpmbuild` (Ubuntu'da `rpm` paketi). iPhone: Xcode ve CocoaPods. Android: JDK 21 ve Android SDK.

#### Komutlar

```bash
npm start                    # arayüz tarayıcıda (http://localhost:3000): biyometri yok, kilit dokununca açılır
npm run build                # arayüz ve Chrome eklentisi: dist/
npm run desktop              # masaüstü uygulaması, geliştirme sürümü (Mac, Windows, Linux)
npm run desktop:paket        # Mac: imzalı uygulama, DMG (ilk kurulum) ve güncelleme zip'i, desktop/paket/
npm run desktop:paket:win    # Windows: kurulum paketi (Windows'ta)
npm run desktop:paket:linux  # Linux: .deb ve .rpm (Linux'ta)
npm run build:ios            # arayüzü derler, iOS projesine aktarır
npm run build:android        # arayüzü derler, Android projesine aktarır
```

**Chrome eklentisi:** `npm run build`, sonra `chrome://extensions` › Geliştirici modu › Paketlenmemiş öğe yükle › `dist/`. Eklenti parçaları değişince eklentiyi oradan yeniden yükle, açık sekmeleri yenile. Eklenti aynı bilgisayardaki masaüstü uygulamasıyla konuşur: geliştirme sürümü (`npm run desktop`) `dist/`'ten yüklenen eklentiyi tanır. Paket yalnız mağazadaki eklentiyle konuşur: `dist/`'ten yüklediğin eklentiyle kullanacağın kendi paketini `CZ_GELISTIRME_EKLENTISI=1` ortam değişkeniyle derle.

**Mac:** Chrome köprüsü, ağ ve iCloud yardımcısı (`Codeyzer Pass Sync`) ve otomatik doldurma uzantısı derlemede imzalanır: Xcode'da takımının geliştirici hesabı açık olmalı. `npm run desktop:paket` takımın Developer ID sertifikasını ister. Geliştirme sürümü iCloud'un geliştirme ortamını kullanır: paketli uygulamayla ve telefonla yalnız aynı ağda eşitlenir.

**Windows:** derleme Windows yardımcısını (Windows Hello, pano, güvenlik duvarı, Chrome köprüsü) Visual Studio'nun C++ araçlarıyla derler. Chrome köprüsünün iki ucu yardımcının imzasını denetler: geliştirme sürümü yardımcıyı kullanıcının sertifika deposundaki `CN=Codeyzer Test` kod imzalama sertifikasıyla imzalar (sertifika güvenilir olmalı), paket `CZ_WIN_SIGN=1` ile imzalanır. İmzasız yardımcıyla uygulama çalışır ama Chrome köprüsü çalışmaz; imzasız kurulum paketinde SmartScreen da uyarır.

**Linux:** kasanın kilidi polkit'le açılır; geliştirme sürümü için kuralı bir kez kur (paket kendisi kurar):

```bash
sudo install -m 644 desktop/linux/com.codeyzer.pass.policy /usr/share/polkit-1/actions/
```

Derleme Chrome köprüsünü (`desktop/linux/kopru.c`) ve küçük bir yerel modülü `cc` ile derler. Paket köprüyü kendi grubunun (`codeyzer-pass`) setgid programı olarak kurar; uygulama yalnız o grubu taşıyan bağlantılara cevap verir. Geliştirme sürümünün köprüsü setgid değildir, geliştirme uygulaması onu denetlemez.

Ubuntu 24.04 ve sonrası ayrıcalıksız kullanıcı ad alanlarını AppArmor'la kısıtlar, geliştirme Electron'u korumalı alanını açamaz. `--no-sandbox` kullanılmaz: Electron'a ad alanı izni veren bir profil bir kez kurulur (paketin kurduğu profil gibi; yolu, deponun tam yoluyla geliştirme Electron'u). `/etc/apparmor.d/codeyzer-pass-gelistirme` dosyasına yazıp `sudo apparmor_parser -r /etc/apparmor.d/codeyzer-pass-gelistirme` ile yükle:

```
abi <abi/4.0>,
include <tunables/global>

profile codeyzer-pass-gelistirme "/depo/yolu/desktop/node_modules/electron/dist/electron" flags=(unconfined) {
  userns,
}
```

**iPhone:** `npm run build:ios`, sonra `npx cap open ios` › cihazını seç › Çalıştır. İlk derlemede Xcode kimlikleri ve App Group'u geliştirici hesabına kaydeder. Otomatik doldurma için telefonda Ayarlar › Genel › Otomatik Doldurma ve Parolalar › Codeyzer Pass.

**Android:** `npm run build:android`, sonra:

```bash
cd android
./gradlew assembleDebug    # JDK 21
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Ya da `npx cap open android` ile Android Studio'da. Otomatik doldurma için uygulamada Ayarlar › İzinler › Otomatik doldurma.

#### Kendi kimliklerin
İmza, iCloud ve Google istemcileri resmi uygulamanın hesaplarına bağlıdır. Kendi derlemende bunları kendininkiyle değiştir:

- **Apple takımı** (`4JNG5348BY`): Xcode projelerinde `DEVELOPMENT_TEAM`. Takım önekli uygulama grubu, imza denetimleri ve başlatma kısıtları da onu taşır; hepsi `git grep 4JNG5348BY` ile bulunur.
- **Apple kimlikleri:** paket kimliği `com.codeyzer.pass` (iPhone ve Mac) ve uzantıları (`com.codeyzer.pass.autofill`, Mac'in ağ yardımcısı `com.codeyzer.pass.ag`), App Group `group.com.codeyzer.pass.v4`, iCloud kapsayıcısı `iCloud.com.codeyzer.pass`. Bunlar takıma kayıtlıdır: başka bir takımla derlerken değişir.
- **Mac imza kimliği:** `desktop/package.json` › `build.mac.identity`.
- **Windows imzası:** sertifikanın parmak izi `desktop/derleme/windows-imza.cjs`'te, yayıncı adı `desktop/package.json` › `build.win.signtoolOptions.publisherName`'de, köprünün kabul ettiği imzacı `desktop/windows/yardimci.cpp` › `kOwnSigners`'ta.
- **Chrome eklentisi:** geliştirme kimliği `public/manifest.json` › `key`'den türer; masaüstünün tanıdığı eklentiler `desktop/src/extensionBridge.ts`'te. Kendi eklentini dağıtacaksan ikisi de değişir.
- **Güncelleme:** yayın deposu `desktop/package.json` › `build.publish`; Linux güncellemesinin imza anahtarı `desktop/src/linux/updateKeys.ts` (kendi anahtarını `node scripts/yayin/linux-imza.mjs anahtar-uret --anahtar <yol>` ile üret).

Kendi derlemen resmi uygulamayla iCloud ve Google Drive üzerinden eşitlenmez. Derlemeni başkalarına dağıtacaksan ad, logo, simgeler ve paket kimlikleri de değişir: [TRADEMARKS.md](TRADEMARKS.md).

#### Google Drive istemcileri
Google Drive ile eşitleme için kendi Google Cloud projende Google Drive API'yi aç ve izin ekranında yalnız `drive.appdata` iznini iste. Her platform kendi istemcisini kullanır:

- **Masaüstü (Mac, Windows, Linux):** istemci kimliği ve gizli değeri depoda yok. Derleme bunları izlenmeyen `desktop/google-istemci.json` dosyasından (`{"id": "…", "secret": "…"}`; `.gitignore`'da) ya da `CZ_GOOGLE_DESKTOP_ID` ve `CZ_GOOGLE_DESKTOP_SECRET` ortam değişkenlerinden okur. Yoksa masaüstünde Drive ile eşitleme görünmez. Google Cloud'da "Desktop app" türünde bir OAuth istemcisi oluştur.
- **iPhone:** iOS türünde bir istemci (gizli değeri yok); kimliği ve dönüş şeması `ios/App/Shared/GoogleDriveAuth.swift` › `clientId`, `callbackScheme`.
- **Android:** kodda istemci kimliği yok: Google Play hizmetleri uygulamanın paket adını ve imzasını Google Cloud'daki Android istemcisiyle eşleştirir. Paket adın ve imza sertifikanın SHA-1'iyle bir Android istemcisi oluştur. Bir istemci tek SHA-1 taşır: her imza anahtarına ayrı istemci gerekir (hata ayıklama anahtarı; Play'den kurulan uygulama için Play Uygulama İmzalama'nın anahtarı). Eşleşmezse Google `DEVELOPER_ERROR` döner.

#### Testler ve geliştirme

```bash
npm run test:run                    # birim testleri (karma mühür ve imza testleri gerçek ML-KEM-1024 ve ML-DSA-87'yle koşar)
npx tsc                             # tip denetimi
npm run test:tarayici               # içerik betiğinin gerçek tarayıcı testleri (başsız Chromium)
npm --prefix desktop run typecheck  # masaüstünün tip denetimi
npm run deneme                      # eklentiyi elle denemek için giriş sayfaları: http://deneme.localhost:4400
npm run desktop:dev                 # masaüstünü geliştirme sunucusuna bağlar (önce ayrı terminalde BROWSER=none npm start)
```

- Android: `cd android && ./gradlew testDebugUnitTest` (JDK 21). Swift paketi: `cd apple && swift test`.
- Tarayıcıda `?profil=2` ayrı depolu ikinci bir "cihaz" açar: iki sekme arasında eşleştirme ve eşitleme gerçek çekirdekle denenir. `?arayuz=macos`, `?arayuz=windows`, `?arayuz=ios` o platformun görünümünü önizler.
- Tanıtım sitesi (pass.codeyzer.com) ayrı pakettir: `npm --prefix site/pass.codeyzer.com ci`, sonra `npm run site`.

Ayrıntılar: [AGENTS.md](AGENTS.md) bölüm 9 ve 10; PR'dan önce hangi komutun geçeceği [CONTRIBUTING.md](CONTRIBUTING.md)'de.

---

### Güvenlik bildirimi

Bir güvenlik açığı bulduysan **herkese açık issue ya da PR açma.** [SECURITY.md](SECURITY.md)'deki yoldan bildir: GitHub'ın özel açık bildirimi (Security › Report a vulnerability) ya da support@codeyzer.com, konu satırında "Güvenlik". Bildirim 7 gün içinde yanıtlanır; doğrulanan açık düzeltilip yayımlanana kadar ayrıntı paylaşılmaz. İletişim bilgisi sitenin [security.txt](https://pass.codeyzer.com/.well-known/security.txt) dosyasında da yazılı (RFC 9116).

---

### SSS

#### Cihazımı kaybedersem?
Kilitliyse kasası açılmaz: anahtarlar cihazın güvenli deposunda, kilidini işletim sistemi açar. Kasası açık başka bir cihazında onu Cihazlar listesinden çıkar: ona yeni parola gitmez, iCloud'daki ve Google Drive'daki kutusu silinir. Gördüğü parolalar onda kalır; önemli hesaplarının parolalarını sitelerde değiştir. Hiçbir cihaza ulaşmamış değişiklikler o cihazla birlikte gider.

#### Bütün cihazlarımı kaybedersem?
Kasa yalnızca cihazlarında durduğu için şifreli bir yedeğin yoksa kasa da gider; biz geri getiremeyiz. Ara sıra Ayarlar › Yedekleme'den şifreli yedek alıp bir USB bellekte sakla; yeni cihazında ilk ekranda "Yedekten geri yükle"yi seçersin.

#### Ana parola yok mu?
Yok. Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar; kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Unutulacak, sızdırılacak tek bir ana parola yoktur. Bunun bedeli: cihazının kilidi kasanın anahtarı olur. Cihaz parolanı güçlü tut ve kimseyle paylaşma.

#### Chrome eklentisi parolalarımı saklıyor mu?
Hayır. Eklenti kasayı tutmaz; aynı bilgisayardaki uygulamaya bir kerelik onayla bağlanır (iki ekranda aynı 6 haneli kod) ve parolayı yalnız seçtiğin hesap için o an ister. Uygulama kapalıysa eklenti hesap gösteremez; kasa kilitliyse kilidi bilgisayarın kendi doğrulamasıyla açtırır.

#### iCloud ya da Google hesabım ele geçirilirse?
Kasan orada durmaz; bulutta yalnızca alıcısı alana kadar bekleyen mühürlü mektuplar vardır. Hesabına giren onları okuyamaz, bıraktığı sahte mektubu cihazların reddeder, kasana cihaz da ekleyemez: yeni cihaz yalnızca QR koduyla ve senin onayınla katılır. Mektupları silebilir ya da kutuyu doldurabilir; bu yalnızca geciktirir, değişiklikler en geç cihazların aynı ağda buluşunca tamamlanır.

#### Kodun açık olması kasayı zayıflatmaz mı?
Hayır. Kullanılan algoritmalar zaten herkesin bildiği standartlar (AES-256-GCM, ECDH, ECDSA, ML-KEM, ML-DSA, HKDF, PBKDF2); kasayı algoritmanın gizliliği değil, cihazındaki anahtar korur. Kodu okuyan anahtarı öğrenmez. Asıl risk kodlama hatasıdır ve onu daha çok göz daha erken bulur.

#### Codeyzer kapanırsa?
Uygulama çalışmak için bize bağlanmaz: kasan cihazlarında ve şifreli yedeğinde durur, cihazların aynı ağda bizsiz eşitlenir. Her sürüm yayımlandıktan iki yıl sonra Apache 2.0 lisansıyla da kullanılabilir. Biz olmazsak uygulamaya güncelleme gelmez, ama kayıtların senin elinde kalır: şifreli yedeğini uygulama olmadan da MIT lisanslı [yedek açıcıyla](yedek-acici/) açıp kayıtlarını görebilirsin.

#### Bağımsız bir denetimden geçti mi?
Hayır, böyle bir söz de vermiyoruz. Kendin denetleyebileceklerin: şifreleme bizim bir kitaplığımızdan değil, platformdan gelir (WebCrypto; iPhone'da ML-KEM ve ML-DSA için Apple'ın CryptoKit'i); eşitleme protokolü, depo ve yedek biçimleri bu depoda belgelidir; testler onlara karşı koşar; [güvenlik sayfası](https://pass.codeyzer.com/tr/guvenlik/) neye karşı korumadığını yazar. Bir sorun bulursan nasıl bildireceğin [SECURITY.md](SECURITY.md)'de.

#### Kim yapıyor?
Tek bir geliştirici, Oğuz Tanrıkulu, Codeyzer adıyla (Codeyzer Screen'i de aynı kişi yapıyor). Arkasında bir şirket ya da hesap verilecek bir yatırımcı yok.

#### Nasıl para kazanıyor?
Bugün kazanmıyor: erken erişimdeyiz ve uygulamalar ücretsiz. Plan, verini ya da kodu değil, hazır, imzalı ve güncellenen uygulamayı satmak. Tam sürüm çıktığında bazı özellikler ücretli olacak; erken erişimde kasasını kuranlar için hepsi ücretsiz kalır. Kayıtlarına erişim ve şifreli yedek hiçbir sürümde kısıtlanmaz; reklam ve analitik yok.

#### Başka bir parola yöneticisinden aktarabilir miyim?
Hayır. Yalnızca iki adımlı doğrulama kodları Google Authenticator'dan taşınır. Parolaların, giriş yaptıkça uygulamanın kaydetmeyi önermesiyle kasana girer (uygulamalarda, Android'de Chrome'da ve bilgisayarda Chrome eklentisiyle).

#### Mağazadaki paketler bu koddan mı derleniyor?
Her sürümün etiketli commit'inden derlenir, ama derlemeler henüz yeniden üretilebilir değil; bunu bayt bayt doğrulayamazsın. Doğrulayabileceğin imzadır: Mac uygulamaları Developer ID'yle (Team ID `4JNG5348BY`) imzalı ve Apple'ın notarizasyonundan geçmiş; AppGallery'deki Android paketi `CN=Codeyzer Pass, O=Codeyzer, C=TR` sertifikasıyla imzalı (SHA-256 `7bd93809f5bcfbceb20e9f19191f6fbe76a216efabfc66b6a8ddd3f4c052a7e8`); Windows uygulamaları kimliği doğrulanmış bireysel bir kod imzalama sertifikasıyla imzalı; Linux paketlerinin güncelleme listesi Ed25519'la imzalı, uygulama güncellemeyi kurmadan önce bu imzayı (açık anahtarı kodda) denetler. Ya da [kendin derle](#kendin-derlersen).

#### Deponun geçmişi neden tek bir commit'le başlıyor?
Kod, özel bir depoda farklı, sunuculu bir sürüm (v3) olarak başladı; geçmişinde o sunucunun kodu ve ayarları var. Açık depo, sunucusuz sürümün sırlar için taranmış tek bir temiz commit'iyle başlar.

#### Masaüstünde neden Electron?
Mac'te, Windows'ta ve Linux'ta tek motor (Chromium): çekirdeğin ML-KEM ve ML-DSA dahil WebCrypto kullanımı her yerde aynı çalışır. Bedeli boyut: Mac uygulaması kurulunca yaklaşık 290 MB. Tauri'yi değerlendirdik; gerekçe `dokumanlar/MASAUSTU_UYGULAMASI.md`'de.

#### Firefox ya da Safari eklentisi var mı?
Henüz yok. Eklenti Chromium tabanlı tarayıcılarda çalışır (Chrome, Edge, Brave, Opera); Firefox ayrı bir uyarlama ister. Mac'te Safari'yi ve diğer uygulamaları sistemin kendi otomatik doldurması Mac uygulamasından doldurur.

---

### Katkı

Katkılar memnuniyetle karşılanır. PR açmadan önce [CONTRIBUTING.md](CONTRIBUTING.md)'deki standardı oku, yapay zekâ aracına da okut. Büyük değişiklikte (yeni özellik, mimari ya da eşitleme protokolü, depo, mektup ve zarf biçimleri, yeni bağımlılık, yeni platform) önce issue açılır ve onay beklenir. PR'lar `dev` dalına açılır. Issue ve PR Türkçe ya da İngilizce yazılabilir; depoya giren metin (arayüz, kod yorumu, belge) Türkçedir. İlk PR'da katkı sözleşmesi ([CLA.md](CLA.md)) onaylanır.

---

### Lisans

Kaynak kodu açıktır ama "açık kaynak" demiyoruz: lisans [FSL-1.1-ALv2](LICENSE.md) (Functional Source License) OSI onaylı bir açık kaynak lisansı değildir. Kodu okuyabilir, denetleyebilir, kendi kullanımın için derleyip değiştirebilir, düzeltme gönderebilirsin. Rakip ticari kullanım (kopyalayıp satmak ya da ticari bir ürün veya hizmette sunmak) yasaktır. Her sürüm, yayımlandığı günden iki yıl sonra Apache 2.0 lisansıyla da kullanılabilir. Yedek açıcı ([yedek-acici/](yedek-acici/)) ayrıdır ve MIT lisanslıdır: kopyalayıp dağıtmak serbesttir.

"Codeyzer" ve "Codeyzer Pass" adları, logo ve uygulama simgeleri lisansa dahil değildir: [TRADEMARKS.md](TRADEMARKS.md). Derlemeni başkalarına dağıtırsan adı, logoyu, simgeleri ve paket kimliklerini değiştir.

---

### İletişim

support@codeyzer.com · [pass.codeyzer.com](https://pass.codeyzer.com)
