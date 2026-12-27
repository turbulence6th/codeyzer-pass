import type { SiteContent } from './types';

export const en: SiteContent = {
  chrome: {
    nav: {
      label: 'Pages',
      download: 'Download',
      skip: 'Skip to content',
      language: 'Language',
    },
    pages: {
      home: 'Home',
      features: 'Features',
      faq: 'FAQ',
      whyPasswordManager: 'Why a password manager',
      noMasterPassword: 'No master password',
      sync: 'Phone and computer sync',
      twoFactor: 'Back up 2FA codes',
      backup: 'Encrypted backup',
      security: 'Security',
      privacy: 'Privacy',
      support: 'Support',
    },
    breadcrumb: 'Breadcrumb',
    footer: {
      tagline: 'Your passwords, only on your devices.',
      label: 'Site map',
      product: 'Product',
      guides: 'Guides',
      trust: 'Trust and support',
    },
    consent: {
      title: 'Cookies on this website',
      text: 'We’d like to use Google Analytics cookies to measure visits. This covers only this website: the Codeyzer Pass apps contain no analytics. If you decline, the measurement code never loads.',
      privacyLink: 'Privacy policy',
      accept: 'Accept',
      decline: 'Decline',
      footerLink: 'Cookie preferences',
    },
  },

  home: {
    meta: {
      title: 'Password manager with no account and no server · Codeyzer Pass',
      description:
        'A password manager with no account and no master password: your fingerprint or face opens it. Your phone and computer sync, and your 2FA codes come along.',
      ogImageAlt: 'The same Codeyzer Pass vault on the Mac and the iPhone',
    },
    hero: {
      eyebrow: 'iPhone, Android, Mac, Windows, Linux and Chrome',
      title: 'A password manager with **no master password and no account.**',
      lead: 'Free during early access, and it never asks for your email. Your fingerprint, your face or your device password unlocks it. Your phone and computer sync directly on the same Wi-Fi, or through your own iCloud or Google Drive when you’re away. **We have no server, so your passwords never reach us.**',
      cta: 'Download',
      macAlt: 'The vault in the Mac app: the list of entries and the GitHub entry’s details, synced with the iPhone',
      iphoneAlt: 'The vault list in the iPhone app, synced with the MacBook Air',
    },
    why: {
      title: 'Why this password manager?',
      lead: 'A password manager keeps your passwords in one place; in return, every site gets its own strong password. With Codeyzer Pass, that place isn’t a server. It’s your own devices.',
      items: [
        {
          icon: 'yuz',
          title: 'No master password, no account',
          body: 'Your fingerprint, your face, Windows Hello or your device password opens the vault. There’s no master password to remember or forget, and the trade-off is plain: your device’s lock becomes the key to your vault.',
          link: { page: 'noMasterPassword', text: 'What protects the vault without one' },
        },
        {
          icon: 'cihazlar',
          title: 'Your phone and computer, whatever the brand',
          body: 'An Android phone with a Mac, an iPhone with Windows or Linux: the same app and the same vault on each. Your devices sync end-to-end encrypted, directly on the same Wi-Fi or through your own iCloud or Google Drive when you’re away; we have no server.',
          link: { page: 'sync', text: 'How your phone and computer sync' },
        },
        {
          icon: 'saat',
          title: 'Your two-factor codes come along',
          body: 'Bring over your Google Authenticator accounts in one go. The codes sit next to your passwords, sync to all your devices and go into your encrypted backup, so changing phones doesn’t lose them.',
          link: { page: 'twoFactor', text: 'Back up and move Google Authenticator codes' },
        },
      ],
    },
    safety: {
      title: 'How safe is this password manager?',
      body: 'Your passwords never reach us, so they can’t be stolen from us. Entries are always written to disk encrypted, and a new device joins your vault only with a QR code and your confirmation. We list what it protects against, and how, one by one on the security page.',
      points: ['No account', 'No analytics', 'No ads', 'No server'],
      securityLink: 'What it protects against, and how: the security page',
      privacyLink: 'Every address the app connects to: the privacy policy',
    },
    start: {
      title: 'Three steps, no account',
      lead: 'Setup never asks for your email or signs you up anywhere. Your devices recognize each other with a QR code.',
      steps: [
        {
          title: 'Create your vault on your first device',
          body: 'The keys are generated on your device and kept in the operating system’s secure storage, behind your device’s lock.',
        },
        {
          title: 'Pair your other device with a QR code',
          body: 'On the device with the open vault, tap **Devices › Add new device** and scan the code with the other one; if the new device is a computer, the computer shows the code and your phone scans it (the computer doesn’t use a camera). When both screens show the same six-digit code, confirm.',
        },
        {
          title: 'It syncs on its own',
          body: 'From then on, every change reaches your other devices as soon as they meet on the same Wi-Fi; you don’t even need the internet. Away from home, it goes through your hidden box in iCloud or Google Drive.',
        },
      ],
      pairingCaption: 'The same code on both screens: only the device you confirm joins the vault, and nobody can step in between.',
      pairingMacAlt: 'Pairing confirmation on the Mac: the iPhone wants to connect, security code 530 114',
      pairingIphoneAlt: 'The same security code, 530 114, on the iPhone, waiting for the Mac to confirm',
    },
    platforms: {
      title: 'Which devices does it run on?',
      lead: 'On phones and tablets, install it from their own store; on computers, with an installer you download.',
      groups: [
        {
          title: 'Phone and tablet',
          items: [
            { icon: 'telefon', name: 'iPhone and iPad', detail: 'iOS and iPadOS 17 or later', links: [{ label: 'App Store', href: '{appStore}' }] },
            {
              icon: 'telefon',
              name: 'Android',
              detail: 'Android 8 or later',
              links: [
                { label: 'Google Play', href: '{googlePlay}' },
                { label: 'AppGallery', href: '{appGallery}' },
              ],
            },
          ],
        },
        {
          title: 'Computer',
          items: [
            {
              icon: 'dizustu',
              name: 'Mac',
              detail: 'macOS 13 or later, Macs with Apple silicon',
              links: [{ label: '.dmg', href: '{desktopMac}', ariaLabel: 'Download the .dmg for Mac' }],
              badge: 'Apple notarized',
            },
            {
              icon: 'dizustu',
              name: 'Windows',
              detail: 'Windows 10 and 11 (x64)',
              links: [{ label: '.exe', href: '{desktopWindows}', ariaLabel: 'Download the .exe for Windows' }],
              badge: 'Digitally signed',
            },
            {
              icon: 'dizustu',
              name: 'Linux',
              detail: 'Ubuntu 24.04, Debian 12, Fedora 40 and later (x64)',
              links: [
                { label: '.deb', href: '{desktopLinuxDeb}', ariaLabel: 'Download the .deb for Linux' },
                { label: '.rpm', href: '{desktopLinuxRpm}', ariaLabel: 'Download the .rpm for Linux' },
              ],
            },
          ],
        },
        {
          title: 'Browser extension',
          items: [
            {
              icon: 'tarayici',
              name: 'Chrome extension',
              detail: 'Chrome, Edge, Brave and Opera on Mac and Windows; Chrome, Edge, Brave and Chromium on Linux. Install the computer app first; the extension fills from it in your browser',
              links: [{ label: 'Chrome Web Store', href: '{chromeWebStore}' }],
            },
          ],
        },
      ],
      link: { page: 'features', text: 'What works on each device: all features' },
    },
    faq: {
      title: 'Frequently asked questions',
      ids: ['trust', 'price', 'iphone-windows', 'lose-all', 'shutdown'],
      link: { page: 'faq', text: 'All questions' },
    },
  },

  features: {
    meta: {
      title: 'Password manager features, device by device · Codeyzer Pass',
      description:
        'Password manager features, device by device: autofill, two-factor codes, passkeys, encrypted backup and sync. What works on each device, and what doesn’t yet.',
    },
    h1: 'Password manager features, device by device',
    lead: 'What Codeyzer Pass does today, and on which device; what it doesn’t do yet is listed too.',
    groups: [
      {
        id: 'vault',
        icon: 'kilit',
        title: 'Vault and sync',
        lead: 'Your vault is encrypted on each device with that device’s own key, and your devices sync with each other without a server of ours.',
        items: [
          {
            icon: 'anahtar',
            title: 'No master password',
            body: 'Each device generates its own keys and keeps them in the operating system’s secure storage. The device’s own authentication opens the vault; biometrics are optional, your device password works too.',
          },
          {
            icon: 'wifi',
            title: 'Directly on the same Wi-Fi',
            body: 'Devices find each other on the local network and sync directly; no internet needed. Codeyzer Pass puts no device name, ID or key in its network announcement.',
          },
          {
            icon: 'ag',
            title: 'Away from home: iCloud or Google Drive',
            body: 'Changes pass as letters sealed to the receiving device through a hidden box in your own iCloud or Google Drive, and are deleted once the receiving device has processed them. Google Drive is optional; the app sees only its own hidden folder in your Drive.',
          },
          {
            icon: 'saat',
            title: 'Even while locked',
            body: 'A locked device picks up letters without opening them and processes them when the vault is unlocked. On Android it picks them up in the background even with the app closed; on iPhone, opening the autofill list fetches what’s waiting.',
          },
          {
            icon: 'birlestir',
            title: 'Conflicts',
            body: 'If the same entry changes on two devices, the latest change wins; the other change is kept on the device that made it, where you can compare and restore it. A deleted entry never comes back from an old copy.',
          },
          {
            icon: 'cihazlar',
            title: 'Adding and removing devices',
            body: 'A new device joins with a QR code and the same security code on both screens, and every device that joins is announced on all your devices. Remove a lost device from the list and it stops receiving new passwords.',
          },
        ],
        link: { page: 'sync', text: 'Syncing between your phone and computer' },
      },
      {
        id: 'autofill',
        icon: 'kalkan',
        title: 'Autofill',
        lead: 'Accounts are suggested by the entry’s website: on a fake page with a different address, your account isn’t offered. A password is handed out only for the account you pick.',
        items: [
          {
            icon: 'goz',
            title: 'No suggestions on fake sites',
            body: 'It matches your account to the entry’s website; if you pick another site’s account from search, it asks before filling. In the Chrome extension and on Android 9 or later, it also asks before filling an account saved for a secure (https) address on an unencrypted (http) page.',
          },
          {
            icon: 'tarayici',
            title: 'Passwords stay out of lists',
            body: 'The system’s suggestion list gets the site and username, never the password. If a page hides the extension’s list to trick you into clicking, the list refuses the click.',
          },
          {
            icon: 'uret',
            title: 'Offers to save',
            body: 'The Chrome extension and Android offer to save a password you’ve just typed; in the extension you can undo an updated password within 5 minutes.',
          },
        ],
        table: {
          head: ['Where', 'How'],
          rows: [
            ['iPhone and iPad', 'The system’s AutoFill provider: passwords and passkeys in Safari and apps; verification codes on iOS 18 or later.'],
            ['Android', 'The system’s autofill service: passwords in apps and browsers; offers to save a new password you type. It doesn’t fill verification code fields yet.'],
            ['Mac', 'The AutoFill extension: passwords in Safari and apps; verification codes on macOS 15 or later.'],
            ['Chrome extension (Mac, Windows, Linux)', 'The site’s accounts under the login field and the verification code in the code field; after you sign in, it offers to save a new password or update a changed one. Works in Chrome, Edge, Brave and Opera.'],
            ['Windows', 'In the browser with the Chrome extension; there’s no autofill in other apps, where you copy the password from the app.'],
            ['Linux', 'In the browser with the Chrome extension (in the distribution packages of Chrome, Edge, Brave and Chromium; not in their Snap or Flatpak versions); there’s no autofill in other apps, where you copy the password from the app.'],
          ],
        },
      },
      {
        id: 'codes',
        icon: 'saat',
        title: 'Two-factor codes',
        lead: 'A two-step verification code lives in the account’s entry: it syncs with the entry and goes into your encrypted backup. An entry can also hold just a code.',
        items: [
          {
            icon: 'qr',
            title: 'Import from Google Authenticator',
            body: 'Scan Google Authenticator’s export QR codes on your phone, with the camera or from a screenshot; you choose which entry each account goes to. The codes reach your computer through sync.',
          },
          {
            icon: 'arti',
            title: 'Adding a new code',
            body: 'Scan the site’s QR code, or paste the setup key or an `otpauth://` link. On Mac and iPhone, if you choose Codeyzer Pass in the system settings, a site’s setup QR code opens right in the app.',
          },
          {
            icon: 'pano',
            title: 'Codes screen',
            body: 'All your codes, live; tap one to copy it, and like a copied password it’s cleared from the clipboard after the time you choose.',
          },
          {
            icon: 'kalkan',
            title: 'The secret key stays put',
            body: 'A code’s secret key never goes to the extension or the page: the extension only gets the current code. Time-based codes (TOTP) are supported; counter-based codes (HOTP) aren’t.',
          },
        ],
        link: { page: 'twoFactor', text: 'Backing up and moving two-factor codes' },
      },
      {
        id: 'passkeys',
        icon: 'anahtar',
        title: 'Passkeys',
        lead: 'A passkey is stronger than a password against phishing. Today Codeyzer Pass creates and uses passkeys on iPhone and iPad.',
        items: [
          {
            icon: 'kalkan',
            title: 'The private key stays put',
            body: 'A passkey’s private key sits in the entry’s secret part; it never goes to the extension, the page or any list.',
          },
        ],
        table: {
          head: ['Where', 'Status'],
          rows: [
            ['iPhone and iPad', 'Passkey provider: creates passkeys in Safari and apps and signs in with them. The passkey syncs to your other devices with the entry and goes into your encrypted backup.'],
            ['Mac, Windows and Android', 'Not yet available as the system’s provider; the passkey shows in the entry.'],
            ['Chrome extension', 'Not a provider. In Chrome on your computer, use the option to sign in with a passkey from another device, scan the QR code and sign in with the passkey on your iPhone.'],
          ],
        },
      },
      {
        id: 'backup',
        icon: 'yedek',
        title: 'Encrypted backup',
        lead: 'Your vault lives only on your devices, so the backup is in your hands: if all your devices are lost, the backup brings your vault back.',
        items: [
          {
            icon: 'yedek',
            title: 'One file, your password',
            body: 'Settings › Backup and import › **Create encrypted backup** writes your whole vault (passwords, verification codes, passkeys) to a single file encrypted with a password you choose; you pick where it goes.',
          },
          {
            icon: 'onay',
            title: 'Restoring',
            body: '**Restore from backup** on a new device’s first screen; with an open vault, from Settings › Backup and import, after seeing what will change.',
          },
          {
            icon: 'tarayici',
            title: 'Opening it without the app',
            body: 'The app saves the MIT-licensed backup opener next to your backup: the opener opens your backup in your browser, offline, and shows your entries on screen.',
          },
          {
            icon: 'kilit',
            title: 'No unencrypted export',
            body: 'There’s no way to export the whole vault to an unencrypted file (such as CSV); entries leave the vault only as an encrypted backup.',
          },
        ],
        link: { page: 'backup', text: 'Encrypted backup and the backup opener' },
      },
      {
        id: 'privacy',
        icon: 'goz',
        title: 'Privacy',
        lead: 'The app asks for no account and carries no analytics, advertising or crash-reporting code. It connects to us only when you send feedback.',
        items: [
          {
            icon: 'sunucu',
            title: 'Every address it connects to is listed',
            body: 'Every address the app connects to is in the privacy policy, with when and why; you can check it yourself with a network monitor.',
          },
          {
            icon: 'pano',
            title: 'Clipboard clearing',
            body: 'With clipboard clearing on, a password you copy is cleared after the time you choose and when the vault locks. On Apple devices it doesn’t reach your other devices, on Windows it stays out of the clipboard history and the cloud clipboard; on Linux, your desktop’s clipboard history may keep it.',
          },
          {
            icon: 'goz',
            title: 'Screen protection',
            body: 'On Android, screenshots and screen recordings see the app as blank by default; on iPhone, the vault doesn’t show in the app switcher.',
          },
          {
            icon: 'ag',
            title: 'Site icons',
            body: 'Icons come straight from each website (the icon file its own page points to), never from an icon service. Turn off Settings › General › “Show site icons” and that device sends no requests to any site.',
          },
        ],
        link: { page: 'privacy', text: 'Privacy policy' },
      },
      {
        id: 'everyday',
        icon: 'uret',
        title: 'Every day',
        lead: 'To generate a strong password, lock the vault on its own and keep it at hand on your computer.',
        items: [
          {
            icon: 'uret',
            title: 'Password generator',
            body: 'Long, random, strong passwords, with a strength meter.',
          },
          {
            icon: 'saat',
            title: 'Auto-lock',
            body: 'The vault locks after the idle time you choose, or as soon as you leave the app if you prefer; on Mac and Windows also when the screen locks or the computer goes to sleep.',
          },
          {
            icon: 'dizustu',
            title: 'In the background on your computer',
            body: 'The desktop app runs in the menu bar, the notification area or the system tray; closing the window doesn’t lock the vault.',
          },
          {
            icon: 'ag',
            title: 'English and Turkish',
            body: 'The app is in English and Turkish; choose the language in Settings › General › Language.',
          },
        ],
        link: { page: 'whyPasswordManager', text: 'What makes a password strong, and why use a password manager' },
        figure: {
          kind: 'phones',
          images: [
            { image: 'iphone-kilit', alt: 'The locked vault on the iPhone: open with Face ID' },
            { image: 'iphone-kayit', alt: 'The GitHub entry’s details on the iPhone: username, password strength and linked apps' },
            { image: 'iphone-uretici', alt: 'The password generator on the iPhone: a very strong 20-character password' },
          ],
          caption: 'The locked vault, an entry’s details and the password generator on the iPhone.',
        },
      },
    ],
  },

  faq: {
    meta: {
      title: 'Password manager FAQ: safety, sync and backup · Codeyzer Pass',
      description:
        'Password manager FAQ: can my passwords be stolen, how does it sync without a server, what if I lose all my devices? Every question about it, answered.',
    },
    h1: 'Password manager FAQ: safety, sync and backup',
    lead: 'If your question isn’t answered here, [write to us]({supportPath}) in English or Turkish.',
    groups: [
      {
        id: 'general',
        title: 'General',
        items: [
          {
            id: 'download',
            q: 'Where do I download it?',
            a: 'iPhone and iPad: the [App Store]({appStore}); Android: [Google Play]({googlePlay}), or [AppGallery]({appGallery}) on Huawei devices; Mac, Windows and Linux: the [release page on GitHub]({desktopReleases}). The Chrome extension is on the [Chrome Web Store]({chromeWebStore}): install the computer app first; the extension fills from it in your browser.',
          },
          {
            id: 'names',
            q: 'Password manager, password vault, password keeper: are they the same thing?',
            a: 'Yes, they’re different names for the same kind of app. Codeyzer Pass is a password manager: it keeps your passwords, two-factor codes and passkeys in an encrypted vault and fills them in on websites and in apps. That vault lives only on your own devices, not on a server.',
          },
          {
            id: 'devices',
            q: 'Which devices does it run on?',
            a: 'iPhone and iPad (iOS and iPadOS 17 or later), Android (8 or later), Mac (macOS 13 or later, Apple silicon), Windows 10 and 11 (x64) and Linux (Ubuntu 24.04, Debian 12, Fedora 40 and later; x64, .deb and .rpm). The Chrome extension works in Chrome, Edge, Brave and Opera on Mac and Windows, and in the distribution packages of Chrome, Edge, Brave and Chromium on Linux (not in their Snap or Flatpak versions). What works on each device is on the [features page]({featuresPath}).',
          },
          {
            id: 'account',
            q: 'Do I need to create an account?',
            a: 'No. Codeyzer Pass asks for no account or email. Your vault is created on your first device, and your other devices join it with a QR code. If you turn on Google Drive sync, you grant access with your own Google account; you never have an account with us.',
          },
          {
            id: 'price',
            q: 'Does it cost anything?',
            a: 'We’re in early access, and every feature is free. When the full version comes out, some features will be paid; for everyone who set up their vault during early access, they all stay free. Access to your entries and the encrypted backup are never paid in any version: you won’t be locked out of your own passwords.',
          },
        ],
      },
      {
        id: 'security',
        title: 'Security',
        items: [
          {
            id: 'steal',
            q: 'Can my passwords be stolen?',
            a: 'Not from us, because we don’t have them: we have no server, and your vault stays encrypted only on your own devices, opened by your devices’ lock. But no software protects against everything: someone who gets hold of your device while it’s unlocked, or together with its passcode, can open the vault too. We list what we protect against, and what we don’t, one by one on the [security page]({securityPath}).',
          },
          {
            id: 'trust',
            q: 'Why should I trust you?',
            a: 'Your passwords never reach us; to protect them you rely on your devices’ lock and on encryption, not on our good intentions. So that you can check the app itself, its [source code]({sourceCode}) is public, and we list every address it connects to in the [privacy policy]({privacyPath}).',
          },
          {
            id: 'master',
            q: 'Without a master password, what protects the vault?',
            a: 'Each device generates its own keys and keeps them in the operating system’s secure storage; Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault. There’s no single master password to forget or leak. The trade-off: your device’s lock becomes the key to your vault, so keep your device passcode strong and don’t share it. More: [a password manager without a master password]({noMasterPasswordPath}).',
          },
          {
            id: 'basket',
            q: 'Isn’t this putting all your eggs in one basket?',
            a: 'A password manager keeps your passwords in one place; in return, every site gets its own [strong password]({whyPasswordManagerPath}). With Codeyzer Pass that place isn’t a server, it’s your own devices: there’s no central copy of vaults, and each device encrypts with its own key. The lid on the basket is your device’s lock, so keep it strong and keep an encrypted backup of your vault.',
          },
          {
            id: 'extension',
            q: 'Can the Chrome extension read my passwords? Will it fill them in on a fake site?',
            a: 'The extension doesn’t keep the vault; it connects to the app on your computer after a one-time approval and fetches a password only for the account you pick. It suggests accounts by the page’s address: on a fake site with a different address the list stays empty, and it asks before filling an account saved for a secure (https) address on an unencrypted (http) page. If a page hides the list to trick you into clicking, it refuses the click. If you copy a password yourself and paste it into a fake page, it can’t stop that.',
          },
          {
            id: 'two-factor-risk',
            q: 'Is keeping two-factor codes in the vault risky?',
            a: 'It’s a trade-off. In the vault, codes are backed up and synced across your devices, so losing your phone doesn’t lose your codes. But whoever takes over the vault gets both the password and the code, which weakens the “separate device” guarantee of two-step verification. For your most important accounts (such as email) you may prefer to keep the code separately; where a site offers passkeys, they’re stronger against phishing.',
          },
          {
            id: 'quantum',
            q: 'Is it protected against quantum computers?',
            a: 'Yes, between current devices. Sync messages travel under a hybrid seal that combines classic ECDH with quantum-resistant ML-KEM-1024: a message copied today stays protected even when quantum computers arrive. The sender and every change to the device list are also signed with quantum-resistant ML-DSA-87 alongside the classic signature: if all your devices are current, even someone with a quantum computer can’t slip in fake messages or a fake device in their name. Messages with an older device keep classic protection, and messages can be forged in that device’s name; the [table on the security page]({quantumPath}) shows which version each platform needs.',
          },
          {
            id: 'source',
            q: 'Is the source code public?',
            a: 'Yes. The [source code]({sourceCode}) is published under the FSL-1.1-ALv2 license: you can read it, review it and build it for your own use; copying it to sell as a competing product is prohibited. Each version becomes Apache 2.0 two years after its release. The algorithms we use are public standards anyway; what protects your vault is the key on your device, not secrecy about the algorithm.',
          },
        ],
      },
      {
        id: 'sync',
        title: 'Sync',
        items: [
          {
            id: 'sync-without-server',
            q: 'How does it sync without a server?',
            a: 'On the same Wi-Fi, your devices find each other on the local network and talk directly; no internet needed. Away from home, changes pass as letters sealed to the receiving device through a hidden box in your own iCloud or Google Drive. More: [syncing between your phone and computer]({syncPath}).',
          },
          {
            id: 'away',
            q: 'Does it sync when I’m away from home?',
            a: 'Yes. iPhone, iPad and Mac sync through a hidden box in your iCloud. On Android, Windows and Linux (and on your Apple devices if you like) you can turn on a hidden app folder in your Google Drive; all your devices must use the same Google account. Every message is sealed on your device; neither Apple, Google nor we can read it.',
          },
          {
            id: 'iphone-windows',
            q: 'Will my passwords sync between my iPhone and my Windows PC?',
            a: 'Yes. They sync directly on the same Wi-Fi. To keep them in sync away from home too, turn on Settings › Sync › “Sync from anywhere with Google Drive” on both, with the same Google account. The same goes for an Android phone and a Mac.',
          },
          {
            id: 'cloud',
            q: 'Are my passwords in the cloud? Can Apple or Google see them?',
            a: 'Your vault isn’t stored in the cloud. Away from home, only changes pass through a hidden box in your iCloud or Google Drive, as letters sealed to the receiving device, and they’re deleted once that device has processed them. Apple and Google can see which of your devices’ boxes received a letter, when, and how big it was (Google also sees which device sent it), not what’s inside; neither can we.',
          },
          {
            id: 'drive',
            q: 'If I connect Google Drive, can the app see my files?',
            a: 'No. The app can only reach its own hidden folder in your Drive; your other files are invisible to it. The folder holds only sealed messages, deleted once the receiving device has processed them.',
          },
        ],
      },
      {
        id: 'loss',
        title: 'Loss and backup',
        items: [
          {
            id: 'lose-device',
            q: 'What if my phone is lost or stolen?',
            a: 'If it’s locked, its vault won’t open: the keys sit in the phone’s secure storage and the operating system unlocks them. If you have another device with an open vault, your vault is still there: remove the lost phone from its **Devices** list (it stops receiving new passwords, and its box in iCloud and Google Drive is deleted), and connect your new phone from it. If you have no other device, choose **Restore from backup** on your new phone’s first launch and set it up from your [encrypted backup]({backupPath}). Either way, the passwords the lost phone has seen stay on it: change the passwords of your important accounts.',
          },
          {
            id: 'new-phone',
            q: 'I’m switching to a new phone. What should I do?',
            a: 'Connect the new phone before you delete the vault on the old one. Install Codeyzer Pass on the new phone and tap **Connect from my other device**; both phones should be on the same Wi-Fi network. On the old phone (or another device with an open vault), choose **Devices › Add new device**, then **Phone or tablet**, and scan the QR code it shows with the new phone. Your items sync to the new phone; then you can remove the old one from the **Devices** list. If you no longer have the old phone, choose **Restore from backup** on the new phone’s first launch and set it up from your [encrypted backup]({backupPath}).',
          },
          {
            id: 'uninstall',
            q: 'What happens if I delete the app?',
            a: 'On a phone or tablet, deleting the app also deletes the vault on that device: your items aren’t kept by us or in an account. If your vault is on another device too, it stays there; when you install Codeyzer Pass again, connect from it with **Connect from my other device** or set it up from your [encrypted backup]({backupPath}). If the vault was only on that device and you have no backup, your items can’t be brought back: before deleting, make an encrypted backup or add a second device.',
          },
          {
            id: 'lose-all',
            q: 'What if I lose all my devices at once?',
            a: 'Your vault lives only on your devices, so without an encrypted backup it’s gone with them; we can’t bring it back. Now and then, go to **Settings › Backup and import**, create an [encrypted backup]({backupPath}) and keep it on a USB drive; on a new device, choose **Restore from backup** on first launch.',
          },
          {
            id: 'shutdown',
            q: 'What happens to my passwords if the company shuts down?',
            a: 'Your passwords aren’t with us; they stay on your devices and in your encrypted backup. The app doesn’t need us to work, and your devices sync on the same network without us. The [source code]({sourceCode}) is public. You can also open your encrypted backup without the app: the app saves the MIT-licensed backup opener next to your backup, and the opener runs in your browser without connecting to the network.',
          },
          {
            id: 'backup-open',
            q: 'Can I open my backup without the app?',
            a: 'Yes. The app saves the backup opener next to your backup: after making a backup, tap **Save opener too**, or choose Settings › Backup and import › **Save the backup opener**. The opener is a single file that runs in your browser: it doesn’t connect to the network, opens your backup with its password and shows your entries on screen only, writing nothing out.',
          },
          {
            id: 'csv',
            q: 'Can I export my passwords to a CSV file?',
            a: 'No. There’s no way to export the whole vault to an unencrypted file: entries leave the vault only as an encrypted backup. If you want to move to another password manager, you can see your entries in the app or in the backup opener and move them over.',
          },
        ],
      },
      {
        id: 'privacy',
        title: 'Privacy',
        items: [
          {
            id: 'data',
            q: 'Do you collect my data?',
            a: 'The app doesn’t collect anything on its own: there is no account, analytics, advertising or crash reporting, and every address it connects to is listed in the [privacy policy]({privacyPath}). Only feedback you choose to send from the desktop app reaches us. This website measures visits with Google Analytics only if you consent; that measurement learns nothing about how you use the app, and the details are in the “Website” section of the same policy.',
          },
        ],
      },
    ],
  },

  whyPasswordManager: {
    meta: {
      title: 'Why use a password manager? · Codeyzer Pass',
      description:
        'Why use a password manager: why reusing one password everywhere is risky, what makes a password strong, and how to use dozens without memorizing them.',
    },
    tag: 'Guide',
    h1: 'Why use a password manager? Reusing one password everywhere isn’t safe',
    lead: 'The safest approach is a separate, long, random password for every site, but nobody can keep dozens of those in their head. This page explains why reusing a password is risky, what makes a password strong, and how to hand the job to a password manager.',
    sections: [
      {
        id: 'reuse',
        title: 'Why is reusing the same password risky?',
        body: [
          'Sites get breached from time to time: their users’ email addresses and passwords end up in someone else’s hands. Attackers then try those email and password pairs on other sites with automated tools, and every account where you reused the password opens. That happens even when the breach wasn’t your fault.',
          'A separate password for every site stops this: a leaked password only works on that one site, and changing it is enough. A small variation (adding the site’s name or a digit at the end) isn’t enough; these tools try variations of known passwords too.',
        ],
      },
      {
        id: 'strong',
        title: 'What makes a password strong?',
        body: [
          'Two things make a password strong: length and randomness. Attackers start with passwords known from breaches, dictionary words and the usual ways people tweak them; if your password isn’t one of those, the number of possibilities to try grows fast with its length.',
        ],
        items: [
          '**Length:** every extra character multiplies the number of possible passwords. In a password drawn from upper and lower case letters, digits and symbols, adding a single character makes the possibilities about 90 times as many.',
          '**Randomness:** passwords people pick follow predictable patterns: a name, a date, a capital first, a digit and an exclamation mark last. Randomly chosen characters or words don’t.',
          '**Rules alone don’t make it strong:** “Password1!” meets the “upper case, digit and symbol” rule, but it adds the most common extras to a dictionary word, so it’s among the first guesses; Codeyzer Pass’s strength meter marks it **Weak** too.',
          '**For a password you need to remember,** a passphrase of a few randomly chosen words works well (like “tile quince compass morning”); let dice or a generator pick the words, not you.',
          '**No need to change it on a schedule:** change it when it has leaked or you suspect it has. Forced periodic changes tend to produce predictable variations (Password1, Password2).',
        ],
        note: 'Current guidance says the same: the digital identity guidelines of NIST, the US standards body (SP 800-63B), tell sites not to impose character-type rules or periodic changes, and to require a change once a password is known to be compromised. The UK’s National Cyber Security Centre (NCSC) recommends passwords made of three random words.',
      },
      {
        id: 'manager',
        title: 'You can’t remember them all: a password manager does',
        body: [
          'A separate, long, random password for every site means dozens of passwords. Memorizing them isn’t possible, and writing them on paper or in an unencrypted note leaves them exposed. A password manager takes over: it generates the password for you, keeps it in an encrypted vault and fills it in on the sign-in page. In Codeyzer Pass:',
        ],
        items: [
          'The **Generate** button in an entry’s form fills in a random 20-character password of upper and lower case letters, digits and symbols; on your phone, the **Generator** screen lets you pick any length from 8 to 64 characters. The Chrome extension also generates and copies a password in one click.',
          'Weak passwords are marked **Weak** in your vault list; the **Weak** filter shows them together, so you know where to start.',
          'If you use the same password for several accounts, those accounts are marked **Reused** and the **Reused** filter shows them together; the entry’s details say how many accounts use the password and take you to them. The app doesn’t open your passwords for this: it compares a fingerprint of each password, computed with your device’s own key.',
          'Autofill suggests your account based on the entry’s site and types the password for you: on iPhone, Android and Mac, and in your browser with the Chrome extension (on Windows and Linux too). The Chrome extension and Android offer to save a new password you type into your vault. What works on which device: [features page]({featuresPath}).',
          'There’s no master password to memorize either: Face ID, Touch ID, your fingerprint, Windows Hello or your device passcode opens the vault. More: [password manager without a master password]({noMasterPasswordPath}).',
        ],
        note: 'When you replace old passwords, start with your most important accounts: email, bank, your phone’s account.',
      },
      {
        id: 'two-factor',
        title: 'One more step: two-step verification',
        body: [
          'With two-step verification on, a leaked password alone isn’t enough to sign in: the sign-in also asks for a short-lived code sent to your phone or generated by an authenticator app. Turn it on wherever you can, starting with your email, since email can reset the passwords of your other accounts.',
          'Codeyzer Pass keeps verification codes in the account’s entry too: the code syncs to your devices with the entry and goes into your encrypted backup. Importing from Google Authenticator, and the trade-off of keeping codes in your vault, are in the [2FA codes guide]({twoFactorPath}).',
        ],
      },
    ],
    related: { title: 'Related pages', pages: ['security', 'backup', 'sync', 'faq'] },
  },

  noMasterPassword: {
    meta: {
      title: 'Password manager without a master password · Codeyzer Pass',
      description:
        'A password manager without a master password: Face ID, Touch ID, a fingerprint, Windows Hello or your device password opens the vault. Where the keys live, and the cost.',
    },
    tag: 'Guide',
    h1: 'A password manager without a master password: your device’s lock opens the vault',
    lead: 'With Codeyzer Pass there’s no master password to remember. Each device generates its own keys and keeps them in the operating system’s secure storage, and the device’s own authentication opens the vault. This page explains what lives where, and the trade-off.',
    sections: [
      {
        id: 'what-opens',
        title: 'What opens the vault?',
        body: [
          'The operating system does the unlocking: Codeyzer Pass never sees your biometric data, only the result of the check. Biometrics are optional; without them, your device password works.',
        ],
        table: {
          head: ['Device', 'What opens the vault, and where the key lives'],
          rows: [
            ['iPhone and iPad', 'Face ID, Touch ID or the device passcode. The key is in the keychain, on this device only and bound to authentication.'],
            ['Android', 'Biometrics such as your fingerprint, or the screen lock. The vault’s key is protected by the Android Keystore.'],
            ['Mac', 'Touch ID, Apple Watch or your Mac’s password. The vault’s key is sealed with a key in the Mac’s security chip (the Secure Enclave).'],
            ['Windows', 'Windows Hello: face, fingerprint or PIN. The vault’s key is bound to a Windows Hello key, kept in the security chip (TPM) when the PC has one.'],
            ['Linux', 'Your desktop’s authentication dialog: your account password, or your fingerprint if set up. The keys are in your desktop’s keyring; the vault’s key is also sealed to this computer (to its security chip, if it has one).'],
          ],
        },
      },
      {
        id: 'why',
        title: 'Why no master password?',
        items: [
          'There’s no master password to forget: as long as you can unlock your device, your vault opens.',
          'There’s no master password to leak or to type into a fake page: your device itself does the unlocking.',
          'There’s no server to try your master password against either: your vault isn’t with us, it’s on your devices.',
          'There’s no account to sign in to: Codeyzer Pass asks for no account or email.',
        ],
      },
      {
        id: 'trade-off',
        title: 'The trade-off: your device’s lock becomes the key to your vault',
        body: [
          'Without a master password, your device’s lock is what protects the vault. Whoever gets your device together with its passcode, or can open it with your biometrics, opens the vault too. If your phone has no passcode, PIN or screen lock, the vault opens without asking as well; once you set a lock, the vault binds to it the next time it opens.',
        ],
        items: ['Keep your device passcode strong and don’t share it.', 'Set a screen lock on your phone.'],
        note: 'Even with the vault open, creating an encrypted backup, adding a new device, connecting a new browser on a computer and deleting the vault on this device ask for your authentication again.',
      },
      {
        id: 'lock-removed',
        title: 'If you remove your device’s lock',
        body: [
          'On iPhone and iPad, if you remove the device passcode, the operating system deletes the vault’s key too; the app tells you on the lock screen and offers to delete the vault on this device. On Android, removing the screen lock also makes the vault’s key unusable. Your vault stays on your other devices: add this device again from one with an open vault, or restore from your encrypted backup.',
        ],
      },
      {
        id: 'all-devices',
        title: 'If you lose all your devices',
        body: [
          'Your vault lives only on your devices, so if they’re all lost together and you have no encrypted backup, the vault is gone too; we can’t bring it back. Now and then, create an [encrypted backup]({backupPath}) and keep it on a USB drive.',
        ],
      },
    ],
    related: { title: 'Related pages', pages: ['sync', 'backup', 'security', 'faq'] },
  },

  sync: {
    meta: {
      title: 'Sync passwords between your phone and computer · Codeyzer Pass',
      description:
        'Sync passwords between your phone and computer, iPhone and Windows or Android and Mac: end-to-end encrypted, no server; directly on Wi-Fi, via your own cloud when away.',
    },
    tag: 'Guide',
    h1: 'Sync passwords between your phone and computer: iPhone and Windows, Android and Mac',
    lead: 'With Codeyzer Pass every device syncs with every other; they don’t need to come from the same company. Changes never pass through a server of ours: on the same Wi-Fi your devices hand them to each other directly, and away from home a hidden box in your own cloud becomes the mailbox.',
    sections: [
      {
        id: 'pairs',
        title: 'Which devices sync with which?',
        body: ['All of them, with each other. On the same Wi-Fi, every paired device syncs directly. Away from home, the route depends on the devices:'],
        table: {
          head: ['Devices', 'Away from home'],
          rows: [
            ['iPhone, iPad and Mac', 'iCloud: Settings › Sync › “Sync from anywhere with iCloud” (on by default).'],
            ['iPhone and Windows', 'Google Drive: on both devices, turn on Settings › Sync › “Sync from anywhere with Google Drive” with the same Google account.'],
            ['Android and Mac', 'Google Drive, the same way.'],
            ['Android, Windows and Linux', 'Google Drive, the same way.'],
          ],
        },
        note: 'On Android devices without Google Play services (such as Huawei), there’s no Google Drive sync: that device syncs with the others on the same Wi-Fi.',
      },
      {
        id: 'pairing',
        title: 'First step: pair your devices with a QR code',
        items: [
          'On the device with the open vault, tap **Devices › Add new device**; you’ll be asked to authenticate again.',
          'The screen asks which device you’re adding. If the new device is a phone or tablet, it scans the QR code shown. If it’s a computer, the computer shows the QR code; on your phone with the open vault, choose “Computer” and scan it. Computers don’t use a camera: to pair two computers, your phone scans the code.',
          'When both screens show the same six-digit security code, confirm. Your vault moves to the new device and sync begins.',
        ],
        ordered: true,
        note: 'Both devices must be on the same Wi-Fi while pairing. You enter no account, IP address or password, and every device that joins is announced on all your devices.',
      },
      {
        id: 'same-wifi',
        title: 'On the same Wi-Fi: no internet needed',
        body: [
          'Paired devices find each other on the local network and hand over changes directly; your home network doesn’t even need to reach the internet. Codeyzer Pass puts no device name, ID or key in its network announcement: the announcement’s name is random, changes every 10 minutes and carries tags only paired devices can recognize. The network name it points to comes from your operating system; on a Mac that is usually the device’s name. Even though the announcement’s name changes, someone on the same network can follow the device by its network address and that name.',
        ],
        figure: {
          kind: 'crop',
          image: 'mac-cihazlar',
          alt: 'The device list on the Mac: the MacBook Air and a synced iPhone',
          caption: 'The device list shows which devices can open your vault and when they last synced.',
        },
      },
      {
        id: 'away',
        title: 'Away from home: the cloud is only a mailbox',
        body: [
          'If the receiving device isn’t on the same network, the change is sealed into a letter only that device can open, left in its hidden box in your own iCloud or Google Drive, and deleted once the recipient has processed it. If the recipient picked the letter up while its vault was locked, the letter stays in the box marked “received” (that’s how the sending device knows it arrived) and is deleted when that vault is unlocked. Your vault isn’t stored in the cloud.',
          'Apple and Google can see which of your devices’ boxes received a letter, when, and how big it was (Google also sees which device sent it), not what’s inside; neither can we. Connecting Google Drive is optional, and the app sees only its own hidden folder in your Drive. iCloud tells your device about a new letter; with Google Drive there’s no server of ours to send a notification, so the box is checked at intervals.',
        ],
      },
      {
        id: 'locked',
        title: 'When the vault is locked or the app is closed',
        items: [
          'While the vault is open, a change is sealed separately for each device and queued; a locked device picks up letters without opening them and processes them when the vault is unlocked.',
          'On Android, a background job (at most every 15 minutes) picks up what’s waiting on the same network and in Google Drive, even when the app is closed.',
          'On iPhone, opening the autofill list fetches waiting letters right away.',
        ],
      },
      {
        id: 'conflicts',
        title: 'If the same entry changes on two devices',
        body: [
          'The latest change wins; a deleted entry never comes back from an old copy on another device (restoring an older backup, however, brings back entries you deleted after it).',
          'If two devices changed the same entry without seeing each other’s change, the device whose change was overwritten keeps its version and tells you once: “Compare” shows both versions side by side, and you can restore the version on that device; if the entry was deleted on another device, you can bring your edit back. Both devices need version 4.0.6 or later.',
          'An entry’s details show how many devices a change has reached or where it’s waiting, and the Devices screen shows the status of each device.',
        ],
      },
      {
        id: 'browser',
        title: 'The browser on your computer',
        body: [
          'The Chrome extension keeps no vault of its own and doesn’t sync separately: it connects to the Codeyzer Pass app on the same computer and fills from its vault. It works in Chrome, Edge, Brave and Opera on Mac and Windows, and in the distribution packages of Chrome, Edge, Brave and Chromium on Linux.',
        ],
      },
    ],
    related: { title: 'Related pages', pages: ['noMasterPassword', 'backup', 'features', 'faq'] },
  },

  twoFactor: {
    meta: {
      title: 'Google Authenticator backup: save and move codes · Codeyzer Pass',
      description:
        'Google Authenticator backup: save your codes and move them to a new phone in one go. They then sync across your devices and go into your encrypted backup.',
    },
    tag: 'Guide',
    h1: 'Back up your Google Authenticator codes and move them to a new phone',
    lead: 'If your two-step verification codes live on a single phone, they can go with it. In Codeyzer Pass a code lives in the account’s entry: it syncs to all your devices with the entry and goes into your encrypted backup.',
    sections: [
      {
        id: 'import',
        title: 'Moving your codes from Google Authenticator',
        items: [
          'In Google Authenticator, choose **Transfer accounts › Export accounts** from the menu and select the accounts to export; the app shows one or more QR codes.',
          'In Codeyzer Pass on your phone, choose “Import from Google Authenticator” on the **Codes** screen or in Settings › Backup and import, and scan the QR code with the camera. You can also pick a screenshot of the QR code, or paste the link.',
          'For each account, choose: link it to an entry in your vault, create a new entry with just the code, or skip it. You can compare the code on each row with the one in Google Authenticator.',
        ],
        ordered: true,
        note: 'The computer app doesn’t use a camera: there you choose a screenshot of the QR code as a file or use the image on the clipboard. If you import on your phone, the codes reach your computer through sync.',
      },
      {
        id: 'trade-off',
        title: 'Two sides of keeping codes in the vault',
        body: [
          'In the vault, codes are backed up and synced across your devices, so losing your phone doesn’t lose your codes. But whoever takes over the vault gets both the password and the code, which weakens the “separate device” guarantee of two-step verification.',
          'For your most important accounts (such as email) you may prefer to keep the code separately; where a site offers passkeys, they’re stronger against phishing.',
        ],
      },
      {
        id: 'add',
        title: 'Adding a new code',
        body: [
          'In an entry’s form, under **Two-step verification**, scan the site’s QR code or paste the setup key or an `otpauth://` link (computers don’t use a camera: there you choose an image of the QR code or use the one on the clipboard); you’ll see a preview of the current code, which the site’s setup asks for.',
          'On Mac and iPhone, if you choose Codeyzer Pass for verification codes in the system settings, a site’s setup QR code opens right in the app.',
        ],
      },
      {
        id: 'fill',
        title: 'Where are codes filled in?',
        body: ['The **Codes** screen shows all your codes live; tap one to copy it, and like a copied password it’s cleared from the clipboard after the time you choose. Autofill depends on the device:'],
        table: {
          head: ['Where', 'Verification code'],
          rows: [
            ['Chrome extension (Mac, Windows, Linux)', 'Suggested in the site’s code field.'],
            ['iPhone and iPad', 'With AutoFill on iOS 18 or later.'],
            ['Mac', 'With AutoFill on macOS 15 or later.'],
            ['Android', 'Autofill doesn’t fill code fields yet; copy the code from the Codes screen.'],
          ],
        },
      },
      {
        id: 'supported',
        title: 'What’s supported, and the limits',
        items: [
          'Time-based codes (TOTP): SHA-1, SHA-256 and SHA-512, 6–8 digits. Counter-based codes (HOTP) aren’t supported.',
          'A code’s secret key never goes to the Chrome extension or the page: the extension only gets the current code.',
          'Codes go into your [encrypted backup]({backupPath}) with their entries. Keep the backup codes sites give you separately.',
        ],
      },
    ],
    related: { title: 'Related pages', pages: ['backup', 'sync', 'features', 'faq'] },
  },

  backup: {
    meta: {
      title: 'Encrypted password backup: open without the app · Codeyzer Pass',
      description:
        'Encrypted password backup: your whole vault in one file, encrypted with a password you choose. Restore it on a new device, or open it without the app, offline.',
    },
    tag: 'Guide',
    h1: 'Encrypted password backup you can open without the app',
    lead: 'Your vault lives only on your devices; if they’re all lost together, only your backup can bring it back. An encrypted backup writes your whole vault to a single file encrypted with a password you choose, and you can open that file without the app.',
    sections: [
      {
        id: 'why',
        title: 'Why back up?',
        body: [
          'We have no server, so we have no copy of your vault either. If you lose your phone, your vault stays on your other devices; but if they’re all gone and you have no encrypted backup, the vault is gone too, and we can’t bring it back. If you use the vault on a single device, a backup matters even more.',
        ],
      },
      {
        id: 'create',
        title: 'Creating a backup',
        items: [
          'Choose Settings › Backup and import › **Create encrypted backup**. You’ll be asked to authenticate again, even with the vault open.',
          'Set a backup password: at least 14 characters, or 10 if the strength meter says at least “Strong”. The app won’t accept an easily guessed password; the strongest choice is a password the app generates for you.',
          'Choose where to save the file. Your whole vault (passwords, verification codes, passkeys) is written to it, encrypted.',
        ],
        ordered: true,
        note: 'Keep the backup on a USB drive; don’t upload it to the cloud or send it by email. Whoever gets the file can try passwords against it on their own computer without limit: it’s only as strong as its password. If you forget the password, the backup won’t open, and we can’t open it either.',
      },
      {
        id: 'restore',
        title: 'Restoring',
        items: [
          'If all your devices are lost: on your new device’s first screen, choose **Restore from backup** and provide the file and its password.',
          'With an open vault, you can also merge a backup into it with Settings › Backup and import › **Restore from backup**: entries you deleted after making the backup come back, and newer changes in your vault are kept. The app first shows what will be added and updated.',
        ],
      },
      {
        id: 'opener',
        title: 'Opening it without the app: the backup opener',
        body: [
          'The backup opener is a single MIT-licensed HTML file that runs in your browser. It makes no network requests at all; it opens your backup with its password and shows your entries, passwords and current verification codes on screen only. It writes nothing to a file or the clipboard.',
          'The app saves the opener next to your backup: tap **Save opener too** when your backup is saved, or save it any time from Settings › Backup and import › **Save the backup opener**. The opener comes inside the app, not from our website: even if the website goes away, you get it from the app you already have. The saved file opens offline; even without us, your entries stay in your hands.',
        ],
      },
      {
        id: 'format',
        title: 'The file format',
        body: [
          'The backup is encrypted with AES-256-GCM, using a key derived from your password with PBKDF2-SHA-256. The number of rounds is measured on the device creating the backup so that derivation takes about a second (at least 600,000) and is stored in the file: every guess is slowed down that much. The format is documented; the documentation is public with the [source code]({sourceCode}).',
        ],
      },
      {
        id: 'no-csv',
        title: 'Why is there no unencrypted export?',
        body: [
          'We haven’t built a way to export the whole vault to an unencrypted file (such as CSV): such a file would carry all your passwords in plain text wherever it was copied. Entries leave the vault only as an encrypted backup. If you want to move to another password manager, you can see your entries in the app or in the backup opener and move them over.',
        ],
      },
    ],
    related: { title: 'Related pages', pages: ['twoFactor', 'noMasterPassword', 'security', 'faq'] },
  },

  security: {
    meta: {
      title: 'Is an offline password manager safe? · Codeyzer Pass',
      description:
        'Is an offline password manager safe? With Codeyzer Pass the vault stays on your devices and sync is sealed to the recipient. What it protects against, what it doesn’t.',
    },
    h1: 'Is an offline password manager safe?',
    updatedLabel: 'Last updated',
    lead: 'Codeyzer Pass has no server: your vault lives **only on your devices** and opens with your devices’ lock. Your passwords never reach us, so they can’t be stolen from us; you do have to trust the app itself, and so that you can check it, its [source code]({sourceCode}) is public. This page explains in plain words what protects you, and it also says, without hiding anything, **what it doesn’t protect against**.',
    toc: 'On this page',
    how: {
      id: 'how',
      heading: 'In plain words: how it works',
      blocks: [
        {
          kind: 'ul',
          items: [
            '**Keys are born on your device.** When you set up your vault, your device generates its own keys and puts them in the operating system’s secure storage. There’s no master password: Face ID, Touch ID, your fingerprint, Windows Hello or your device password unlocks it, and the operating system performs the check.',
            '**The vault is encrypted on the device.** Entries are always written to disk encrypted. While the vault is open, only the list details (site, username) are kept in memory; passwords are decrypted only at the moment they’re used. Each device uses its own key; there’s no key shared by all your devices.',
            '**Changes travel as sealed letters.** When you change an entry, your device seals the change separately for each of your other devices: only the receiving device can open the letter, and it verifies that the sender is a device in your vault.',
            '**The cloud is only a mailbox.** On the same Wi-Fi, your devices hand letters to each other directly. Away from home, a letter waits in a hidden box in your own iCloud or Google Drive until its recipient has processed it, and is then deleted (if the recipient’s vault is locked, the letter is marked “received” when picked up and deleted once that vault is unlocked). Your vault isn’t stored there.',
            '**You decide who joins your vault.** A new device joins only with a QR code and with your approval once both screens show the same security code.',
          ],
        },
      ],
    },
    layers: {
      id: 'layers',
      heading: 'The layers that protect your passwords',
      lead: 'Each layer stands against a different threat.',
      items: [
        {
          icon: 'parmakIzi',
          title: 'Your device’s lock',
          against: 'Against someone who takes your device',
          body: 'The keys sit in the operating system’s secure storage; Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault. On phones and on Windows, the key isn’t handed out without authentication, not even to the app itself.',
        },
        {
          icon: 'kilit',
          title: 'Encryption on the device',
          against: 'Against someone who copies your disk',
          body: 'Entries are written to disk encrypted: they can’t be read without the key, and a tampered entry won’t open. While the vault is open only the list details are kept in memory; a password, a verification code’s key or a passkey is decrypted only when it’s used, and only for that entry. To show which accounts share a password, the list details hold a fingerprint of each password computed with the device’s key: it never leaves the device, and without the key no one can recover a password from it by guessing.',
        },
        {
          icon: 'muhur',
          title: 'Letters sealed to the recipient',
          against: 'Against someone watching the network or the cloud',
          body: 'Every change is sealed to the receiving device and its sender is verified: a letter captured on the way or in the cloud can’t be opened, and a forged one isn’t accepted. Between current devices, both the seal and the sender’s signature also withstand quantum computers.',
        },
        {
          icon: 'qr',
          title: 'Your approval',
          against: 'Against a device trying to sneak into your vault',
          body: 'A new device joins only with a QR code and once you confirm the same security code on both screens. The list of devices that can open the vault is signed; once you remove a lost device from it, that device stops receiving new passwords.',
        },
        {
          icon: 'goz',
          title: 'Filling the right site',
          against: 'Against fake websites',
          body: 'Autofill matches your account to the entry’s website: on a fake page with a different address, your account isn’t suggested. In the Chrome extension and on Android (9 or later), an account saved for a secure (https) address isn’t filled on an unencrypted (http) page without asking first. Sites that share one account system (like steampowered.com and steamcommunity.com) are matched from Apple’s public list: the list is built into the app, never downloaded, and the suggestion shows the site the account was saved for.',
        },
        {
          icon: 'tarayici',
          title: 'Secrets stay where they belong',
          against: 'Against a malicious page',
          body: 'A password is handed out only for the account you pick; lists and the system’s suggestion list never hold passwords. Two-factor code secrets and passkeys’ private keys never go to the browser. The extension’s list refuses the click if a page hides it to trick you into clicking.',
        },
      ],
      more: 'The algorithms we use and the platform table for quantum-resistant sync are below, [in the technical details]({securityTechPath}).',
    },
    tech: {
      id: 'tech',
      heading: 'Technical details',
      lead: 'What protects your vault isn’t a server’s good intentions, it’s math. The building blocks we use:',
      items: [
        {
          icon: 'kilit',
          title: 'AES-256-GCM on the device',
          body: 'Entries are always written to disk encrypted. The key sits in the operating system’s secure storage, behind your device’s lock. Each entry’s list details are encrypted separately: opening the vault decrypts only those, an entry’s secret fields are decrypted when they’re used.',
        },
        {
          icon: 'muhur',
          title: 'Sync sealed to the recipient',
          body: 'Every message is sealed to the recipient’s public keys: classic ECDH P-256 together with quantum-resistant ML-KEM-1024. The sender is authenticated with both devices’ long-term keys (ECDH P-256) and a quantum-resistant ML-DSA-87 signature: no other device can write a message in its name; a captured message can’t be replayed.',
        },
        {
          icon: 'wifi',
          title: 'No identity on the network',
          body: 'Codeyzer Pass puts no device name, ID or key in its network announcement. The announcement’s name changes every 10 minutes and carries tags only paired devices can recognize. Someone on the same network can still follow the device by its network address.',
        },
        {
          icon: 'qr',
          title: 'Pairing you verify by eye',
          body: 'Pairing starts with a QR code and shows the same security code on both screens. No device you haven’t confirmed can join the vault.',
        },
        {
          icon: 'birlestir',
          title: 'Consistent merging',
          body: 'If the same entry changes on two devices, the latest change wins; a deleted entry never comes back from an old copy (hybrid logical clock).',
        },
        {
          icon: 'cihazlar',
          title: 'Signed device list',
          body: 'Every device that joins or leaves the vault is recorded with the signature of the device that made the change: classic ECDSA P-256 together with quantum-resistant ML-DSA-87 (NIST FIPS 204). Once a device’s ML-DSA key is known, its messages and list changes without that signature are rejected: stripping the signature doesn’t fall back to classic protection, and the key can’t be removed or replaced. Once you remove a lost device from the list, it stops receiving new passwords; we recommend changing the passwords it has seen.',
        },
      ],
      quantum: {
        id: 'quantum',
        title: 'Sync built to withstand quantum computers',
        body: 'An encrypted message copied from the network or the cloud today could be attacked years from now with a powerful quantum computer (“harvest now, decrypt later”). That’s why sync messages travel under a **hybrid seal**: classic ECDH P-256 together with quantum-resistant **ML-KEM-1024** (NIST FIPS 203). A message stays closed unless both are broken; Apple’s iMessage and Signal take the same approach. A **hybrid signature** protects the sender and the device list too: quantum-resistant **ML-DSA-87** (NIST FIPS 204) alongside the classic signature. Both use NIST’s highest security category (5). Even someone who could forge the classic signature with a quantum computer can’t get a message or a device-list change accepted in the name of a device whose ML-DSA key is known without that ML-DSA signature.',
        platforms: [
          { icon: 'telefon', name: 'iPhone and iPad', status: 'yes', statusLabel: 'Yes', detail: 'iOS and iPadOS 26 or later' },
          { icon: 'telefon', name: 'Android', status: 'yes', statusLabel: 'Yes', detail: 'Android System WebView 156 or later; on most devices it updates itself' },
          { icon: 'dizustu', name: 'Mac', status: 'yes', statusLabel: 'Yes', detail: 'macOS 13 or later' },
          { icon: 'dizustu', name: 'Windows', status: 'yes', statusLabel: 'Yes', detail: 'Windows 10 and 11' },
          { icon: 'dizustu', name: 'Linux', status: 'yes', statusLabel: 'Yes', detail: 'x64 distributions (.deb and .rpm)' },
          { icon: 'tarayici', name: 'Chrome extension', status: 'na', statusLabel: 'Not needed', detail: 'Carries no sync messages; it talks directly to the app on this computer' },
        ],
        note: 'The hybrid seal and the hybrid signature are used automatically when both devices support them; messages to and from an older device (such as an iPhone XS or XR, which can’t update to iOS 26) use the classic seal and signature (ECDH and ECDSA P-256). The app shows a device that doesn’t support quantum-resistant sync on the Devices screen and says what to update. The vault on each device is encrypted with AES-256-GCM: symmetric encryption already withstands quantum computers. When a new device joins the vault, both devices’ quantum-resistant keys are verified during pairing (with a digest in the QR code, with the QR code’s one-time secret and with a security code both sides add randomness to), and the first transfer of the vault also travels under the hybrid seal. Known limits: an older device itself is only as well protected as classic cryptography against an attacker with a quantum computer; if your vault includes an older device, such an attacker can forge messages in its name to add a fake device or change entries (entries aren’t signed separately per device), which is why the app points out the older device; when an already paired device first announces its quantum-resistant key (for example after an update), the key is learned over a path protected by classic signatures, so against such an attacker stepping in at exactly that moment the protection is classic.',
      },
    },
    visibility: {
      id: 'visibility',
      heading: 'Who can see what',
      blocks: [
        {
          kind: 'p',
          text: 'Without a server of ours, nobody in between holds your data. Sync can still pass through other companies’ infrastructure; this is all each of them can see:',
        },
        {
          kind: 'table',
          head: ['Who', 'What they can see'],
          rows: [
            [
              '**We**',
              'Nothing about your vault or how you use the app. The app asks for no account and sends no analytics or crash reports; only feedback you choose to send from the desktop app reaches us.',
            ],
            [
              '**Apple**, if iCloud sync is on',
              'Which of your devices’ boxes received a sealed letter, when, and how big it was; when a letter picked up by a locked device was marked “received” and when it was deleted (the deletion roughly shows when that device’s vault was unlocked). Not what’s inside.',
            ],
            [
              '**Google**, if you connected Google Drive',
              'Which of your devices sent a sealed letter to which device’s box in the hidden app folder of your Drive, when, and how big it was; when a letter picked up by a locked device was marked “received” and when it was deleted (the deletion roughly shows when that device’s vault was unlocked); devices appear as random-looking IDs, not by name. Not what’s inside.',
            ],
            [
              '**Someone on the same network**, such as café Wi-Fi',
              'That there’s a Codeyzer Pass device on the network and that two devices are talking, and that two devices announcing the same tag are paired. The announcement points to the network name your operating system gives the device; on a Mac that is usually the device’s name. Even though the announcement’s name changes every 10 minutes, they can follow the device by its network address and that name. Not your device’s ID, how many devices you have, or what they say.',
            ],
            [
              '**GitHub**, in the Mac, Windows, Linux, iPhone, iPad and Android apps',
              'Your IP address and the requested file (on desktop, platform and version; on phones and tablets, the file listing the store versions) when the app checks for updates. Nothing about your vault or how you use the app; requests carry no account, cookie or device-specific identifier. You can turn off automatic checking in Settings › About.',
            ],
            [
              '**The websites in your entries**',
              'Your IP address, from the request made to the website itself to show its icon, as with any visit. The Chrome extension makes no such request. If you turn off Settings › General › “Show site icons”, that device sends no requests to any website.',
            ],
          ],
        },
      ],
    },
    threats: {
      id: 'threats',
      heading: 'What it protects against, and what it doesn’t',
      lead: 'No software protects against everything. Here, one by one, is what we protect against, what we partly protect against and what we can’t protect against.',
      head: ['Threat', 'Status', 'What happens'],
      labels: { yes: 'Protected', partial: 'Partly', no: 'Not protected' },
      rows: [
        {
          status: 'yes',
          threat: 'A server being hacked or leaking',
          detail: 'There’s no server of ours where vaults are collected, no central place to hack: your vault lives only on your own devices. Our feedback server holds only what you choose to send (text, e-mail address, screenshot).',
        },
        {
          status: 'yes',
          threat: 'A locked or switched-off phone being stolen',
          detail: 'The keys sit in the phone’s secure storage, and the operating system unlocks them. Without your phone’s lock, the vault won’t open.',
        },
        {
          status: 'yes',
          threat: 'Someone listening on the network',
          detail: 'They can’t see what’s in the letters, your devices’ IDs or how many devices you have; replaying a sync message they captured gets them nothing.',
        },
        {
          status: 'yes',
          threat: 'Someone getting into your iCloud or Google account',
          detail: 'Only sealed letters are there: they can’t read them, your devices reject any forged letter they leave, and they can’t add a device to your vault. They can delete letters, mark them “received” or fill the box: that only delays things (the receiving device still picks up a marked letter). Your device leaves a letter again when its recipient hasn’t received it, and the changes complete at the latest when your devices meet on the same network. Only a device’s own verified message can say that it no longer reads a box.',
        },
        {
          status: 'yes',
          threat: 'A stranger’s device trying to join your vault',
          detail: 'Only a device you pair with a QR code and confirm with the same security code on both screens can join; messages from any other device are rejected. Adding a device asks for your identity again, and the new device is announced on all your devices.',
        },
        {
          status: 'yes',
          threat: 'Someone getting a backup or a copy of your Mac’s disk',
          detail: 'Your vault’s key is bound to your Mac’s security chip and never leaves it; the keys aren’t included in Time Machine backups either. Even with a backup, a disk copy or files moved with Migration Assistant, plus your Mac’s password, your vault doesn’t open on another Mac. The trade-off: when your Mac is restored from Time Machine or your vault is moved to a new Mac, you reconnect it (from another device whose vault is open, or from an encrypted backup).',
        },
        {
          status: 'partial',
          threat: 'A locked computer being stolen',
          detail: 'The keys are tied to your user account in the operating system; disk encryption (such as FileVault, BitLocker or LUKS) should be on. On Windows, the vault’s key is also bound to Windows Hello: even someone who knows the account password can’t open it without Windows Hello. On a Mac, it’s bound to the security chip: even if the disk is read on another computer, the vault doesn’t open, but someone who knows your password can open it on the Mac itself. On Linux, it’s bound to the computer: if it has a security chip (TPM), the vault doesn’t open even if the disk is read on another computer, but someone who knows your password can open it on the computer itself.',
        },
        {
          status: 'partial',
          threat: 'Malware running under your account on your computer',
          detail: 'On Mac, Windows and Linux it can’t take the vault’s key without a prompt, nor connect a new browser without one: connecting needs your approval in the app, and approving asks for your authentication again. Even if it reads the Chrome extension’s pairing key, it can’t use it to ask for passwords directly: the app only talks to our own bridge program (it recognizes it by its signature on Mac and Windows, and by the system group the package gives it on Linux), and the bridge only runs when a browser starts it and only while it talks to that browser (a signed one on Mac and Windows, one installed by the system on Linux; on macOS 14 and later the operating system checks this too). But it can get past this by running a browser under its own control; on Windows and Linux it can fake the process that starts the bridge; on Windows it can trigger a Windows Hello prompt of its own; it can’t read or change the app’s memory directly, but it can wait for the app to start and get in at that first moment, load its own code into the app’s windows, or have a modified copy of the app opened through its own shortcut (the installed app’s files are in Program Files, which it can’t change without administrator rights). On Linux it can make the vault’s authentication dialog appear (it can’t change its text); it can’t read the app’s memory while the vault is unlocked, because the app’s processes are closed to memory reads. But it can tamper with the app’s next launch (for example by having it opened through its own shortcut); that launch loses this protection too. While the vault is open only the entries’ list details are kept in memory and a password is decrypted only when it’s used; but something that can read memory can catch that moment too.',
        },
        {
          status: 'partial',
          threat: 'Fake websites (phishing)',
          detail: 'Autofill won’t suggest your account on a fake page with a different address, and if you pick another site’s account from search, it warns you before filling. But if you copy and paste the password or type it yourself, we can’t stop that, and two-factor codes can be typed into a fake page too. Passkeys are the strongest defense against phishing; we support them on iPhone.',
        },
        {
          status: 'partial',
          threat: 'Someone who can run scripts on a site (a vulnerable or hijacked site)',
          detail: 'They can’t open the extension’s account list unless you click or type in the field, and they can’t make you pick from it by moving it under your pointer, hiding it or shrinking it. They can’t have your password filled into a form that sends it to another site without a warning. They can’t open the save prompt themselves or silently change your saved password; you can undo an update within 5 minutes. But when you fill your password on that site, the page can read it: that’s true of every password manager.',
        },
        {
          status: 'partial',
          threat: 'Another app on your phone',
          detail: 'Autofill recognizes apps by their signature: it doesn’t offer the real app’s account to a look-alike with the same name. It trusts the site address an app reports only in widely used browsers whose signature it verifies; before trusting a beta or less-known browser, it asks you. An app can’t save a password under another site’s or app’s name, and it can’t get linked to one of your entries without asking: Codeyzer Pass asks you first. On Android, screenshots and screen recordings see Codeyzer Pass’s screen as blank unless you allow them. But an app sees the password you fill into it yourself, and an app you’ve given accessibility access can read what’s on the screen.',
        },
        {
          status: 'partial',
          threat: 'Your encrypted backup file being stolen',
          detail: 'Whoever steals the file can try passwords on their own computer without limit: it’s only as strong as your backup password. The app requires at least 14 characters (10 for a password mixing upper and lower case letters, numbers and symbols), refuses easy-to-guess passwords and makes every guess slow; a password the app generates is the strongest. Don’t upload the file to the cloud.',
        },
        {
          status: 'partial',
          threat: 'A device that was taken, then removed from the list',
          detail: 'A removed device gets no new passwords; what it has seen stays on it, so change those passwords on their websites. Until the removal reaches your other devices, they may still send it new passwords: a device it hasn’t reached shows a warning in Devices, so connect that device to the internet. Every new password sent from the device you removed it on also carries the removal, so those passwords don’t reach the removed device through another device either. Whoever had it may have added another device to your vault: when you remove a device, the app lists the devices known only through it, so you can remove them together. Even with its keys, it can’t stay on the list by claiming it removed the device that removed it first: if it tries, that device drops off the list too, and you add it to your vault again.',
        },
        {
          status: 'partial',
          threat: 'Someone who can write to your disk (without the key)',
          detail: 'They can’t read entries or add fake ones. They can roll a single entry back to an older encrypted version or delete it: syncing with your other device fixes it; in a single-device vault the entry stays old until it changes again.',
        },
        {
          status: 'partial',
          threat: 'Tampering with the update channel (our GitHub account taken over or traffic altered on the way)',
          detail: 'The desktop app installs only updates we signed: on Mac our Developer ID signature (releases are also notarized by Apple), on Windows the code signing certificate issued in our name, on Linux our own signature on the update list. An update whose signature doesn’t match isn’t installed, and the app can’t be rolled back to an older version. On phones and tablets the store installs updates and the app reads only the version number from GitHub: whoever takes over our GitHub account can at most show a false “new version” notice, and “Update” still opens the app’s official store page. But whoever takes over our GitHub account could hide new releases and delay updates. On Linux the system doesn’t verify the package of the first installation; while the system asks for your password to install, a program running under the same user account could swap the waiting file. If our signing keys themselves are compromised, this layer doesn’t protect (see: a malicious update, below).',
        },
        {
          status: 'partial',
          threat: 'Quantum computers',
          detail: 'Letters between current devices travel under a quantum-resistant hybrid seal, and their sender and the device list are also protected by a quantum-resistant signature. A newly joining device’s keys are verified with the QR code during pairing. The quantum-resistant algorithms (ML-KEM-1024 and ML-DSA-87) are at NIST’s highest security category (5). Messages with an older device and the moment a paired device first announces its key keep classic protection; if your vault includes an older device, a message forged in its name is accepted on all your devices (see “What if quantum computers arrive?” below).',
        },
        {
          status: 'no',
          threat: 'An unlocked, compromised device',
          detail: 'While the vault is open, entries are in that device’s memory: someone who grabs it unlocked, or malware running on it with full privileges, can see them. No design can prevent this; remove the device from the list and change the passwords on their websites. Such a device can also falsely claim that a change or a device removal has reached another of your devices, so your other devices stop resending it; no entry is lost, and the gap closes once your devices hear from each other directly.',
        },
        {
          status: 'no',
          threat: 'Someone who gets your device and its lock',
          detail: 'There’s no master password; your device’s lock opens the vault: whoever gets your phone together with its passcode, or can unlock it with your biometrics, opens the vault too. Keep your device passcode strong and don’t share it.',
        },
        {
          status: 'no',
          threat: 'A phone without a lock',
          detail: 'If your phone has no passcode, PIN or screen lock, the vault opens without asking too. Once you set a lock, the vault binds to it at the next unlock.',
        },
        {
          status: 'no',
          threat: 'Losing all your devices at once',
          detail: 'The vault lives only on your devices: if they’re all lost and you have no encrypted backup, the vault is gone, and we can’t bring it back. A change lost before it reached another device is gone with that device too.',
        },
        {
          status: 'no',
          threat: 'A malicious update',
          detail: 'You have to trust the app itself: if our signing or store accounts were compromised, a malicious version could be published. The [source code]({sourceCode}) is public so anyone can spot such a change; verifying that the app you install was built from that code is a long-term goal.',
        },
      ],
    },
    scenarios: {
      id: 'what-if',
      heading: 'What happens if',
      items: [
        {
          icon: 'kayip',
          question: 'What if my phone is lost or stolen?',
          answer: 'If it’s locked, its vault won’t open. On another device with an open vault, remove it from the **Devices** list: it stops receiving new passwords, and its box in iCloud and Google Drive is deleted. The passwords it has seen stay on it; change the passwords of your important accounts on their websites. Your vault stays on your other devices, and you add your new phone with a QR code; if you have no other device, you set up the new phone from your encrypted backup.',
        },
        {
          icon: 'cihazlar',
          question: 'What if I lose all my devices at once?',
          answer: 'Your vault lives only on your devices, so without an encrypted backup it’s gone; we can’t bring it back. If you have a backup, choose **Restore from backup** on first launch on your new device and give the file and its password. That’s why we recommend creating an encrypted backup now and then and keeping it on a USB drive.',
        },
        {
          icon: 'sunucu',
          question: 'What if Codeyzer shuts down?',
          answer: 'The app doesn’t need us to work: your vault stays on your devices and in your encrypted backup, and your devices sync on the same network without us. The [source code]({sourceCode}) is public; each version becomes Apache 2.0 two years after its release. Without us, the app would get no more updates, but your entries would stay in your hands. You can also open your encrypted backup without the app: the app saves the MIT-licensed backup opener next to your backup, and the opener runs in your browser without connecting to the network and shows your entries on screen.',
        },
        {
          icon: 'ag',
          question: 'What if someone gets into my iCloud or Google account?',
          answer: 'Your vault isn’t stored there; the cloud only holds sealed letters waiting for their recipient to process them. Whoever gets into your account can’t read them, your devices reject any forged letter they leave, and they can’t add a device to your vault either: a new device joins only with a QR code and your approval. They can delete letters, mark them “received” or fill the box: that only delays things (the receiving device still picks up a marked letter). Your device leaves a letter again when its recipient hasn’t received it, and the changes complete at the latest when your devices meet on the same network.',
        },
        {
          icon: 'kalkan',
          question: 'What if quantum computers arrive?',
          answer: 'Sync letters between current devices travel under a hybrid seal: ECDH P-256 together with quantum-resistant ML-KEM-1024. A letter copied today stays closed even if ECDH is broken one day, as long as ML-KEM isn’t. The sender and every change to the device list are also signed with quantum-resistant ML-DSA-87 alongside the classic signature: once a device’s ML-DSA key is known, its unsigned or falsely signed messages and changes are rejected, and stripping the signature doesn’t lower the protection. The limits: messages with an older device (such as an iPhone that can’t update to iOS 26) use the classic seal and signature, and that device is only as well protected as classic cryptography; if your vault includes such a device, someone with a quantum computer can forge messages in its name to add a fake device or change entries; the moment a paired device first announces its quantum-resistant key (for example after an update) is classic against someone with a quantum computer stepping in at exactly that moment. When a new device joins, both devices’ keys are verified with the QR code, and the first transfer of the vault also travels under the hybrid seal. The versions for each platform are [in the table above]({quantumPath}).',
        },
      ],
    },
    verify: {
      id: 'verify',
      heading: 'How to check',
      blocks: [
        { kind: 'p', text: 'So you don’t have to take our word for it:' },
        {
          kind: 'ul',
          items: [
            '**Source code:** [published on GitHub]({sourceCode}) under the FSL-1.1-ALv2 license. Anyone can read it, review it and build it for their own use; copying it to sell as a competing product is prohibited. Each version becomes Apache 2.0 two years after its release.',
            '**Network traffic:** every address the app connects to is listed in the [privacy policy]({connectionsPath}); the app has no telemetry, analytics or crash reporting. You can see this for yourself with a network monitor such as Little Snitch or LuLu.',
            '**Reporting a vulnerability:** if you find a security issue, report it to [{supportEmail}]({securityMailto}) with “Security” in the subject line. We reply within 7 days; details aren’t shared until a confirmed issue is fixed, and you’re credited if you wish. The contact details are also in this site’s [security.txt]({securityTxtPath}) file (RFC 9116).',
            '**This page:** describes what the app does today. It’s updated when the app changes; the date is at the top.',
          ],
        },
      ],
    },
  },

  privacy: {
    meta: {
      title: 'Privacy Policy · Codeyzer Pass',
      description:
        'Codeyzer Pass collects no data from you: no account, analytics or ads, and your vault never reaches us. Only feedback you send does. Every connection and permission.',
    },
    h1: 'Privacy Policy',
    updatedLabel: 'Last updated',
    lead: 'This policy covers the iPhone, iPad, Android, Mac, Windows and Linux apps and the Chrome extension of **Codeyzer Pass**, developed by **{developerName}**, and this website. Codeyzer Pass **collects no data from you:** it asks for no account and carries no analytics, advertising or crash-reporting code, and **we have no server for your vault.** The entries in your vault stay only on your devices, encrypted, and sync between them end-to-end encrypted. Only feedback you choose to send from the Mac, Windows or Linux app reaches us (see “Feedback” below). This website’s own visit measurement runs only if you consent and doesn’t cover the app (see “Website” below).',
    sections: [
      {
        id: 'collected',
        heading: 'Data we collect',
        blocks: [
          {
            kind: 'table',
            head: ['Data', 'Status'],
            rows: [
              ['Name, e-mail address, phone number', 'Not collected. The app asks for no account and no identity details. Your e-mail address reaches us only if you enter it in feedback to get a reply.'],
              ['Entries in your vault', 'Never reach us. They stay only on your devices, encrypted (see “What stays on your devices” below).'],
              ['Usage analytics, advertising ID, crash reports', 'None. The app contains no code that collects them.'],
              [
                'Feedback (Mac, Windows and Linux apps)',
                'Only if you send it: the text you write and, if you add them, your e-mail address and a screenshot; the app’s version and language and your operating system’s version (see “Feedback” below).',
              ],
              ['Location, contacts, photos', 'Not accessed.'],
              [
                'Cookies',
                'None in the app. This website uses Google Analytics cookies for visit measurement only if you consent (see “Website” below).',
              ],
            ],
          },
          {
            kind: 'p',
            text: 'If you e-mail us for support, we use your address and message only to reply to you (see “Support e-mails” below).',
          },
          {
            kind: 'p',
            text: 'On AppGallery, the app’s privacy tags list what it handles only on your device (your entries, the clipboard, the installed browsers, the device’s name and its local network address) as data collected for app functionality: Huawei counts data handled on the device as collected. None of it reaches us or anyone else.',
          },
        ],
      },
      {
        id: 'on-device',
        heading: 'What stays on your devices',
        blocks: [
          {
            kind: 'p',
            text: 'Your vault, meaning website addresses, usernames, passwords, notes, two-factor code secrets and passkeys, stays only on your devices:',
          },
          {
            kind: 'ul',
            items: [
              'Each device encrypts its vault with a key it generated itself (AES-256-GCM); plain text is never written to disk.',
              'The keys live in the operating system’s secure storage: the keychain on Apple devices, the Android Keystore on Android, a key bound to Windows Hello on Windows and a key bound to the computer (to its security chip, the TPM, if it has one) on Linux. Face ID, Touch ID, your fingerprint, Windows Hello or your device password unlocks them; the operating system performs the check, and your biometric data is never given to the app.',
              'While the vault is open, only the entries’ list details (site, username) are kept in memory; passwords, verification code keys and passkeys are decrypted only at the moment they’re used. Everything is released when the vault locks.',
              'Your devices’ names, the Codeyzer Pass version on each, the public keys created during pairing and the list of devices that can open the vault are also kept on your paired devices.',
              'Icons of the websites in your entries are cached on each device, encrypted with the vault key, and are not synced. On a device where you turn off Settings › General › “Show site icons”, the icons are deleted.',
              'Settings (such as the auto-lock and clipboard timeouts) stay on that device only.',
              '**Clipboard:** before clearing a password or verification code you copied, the app checks that the clipboard still holds it, so it doesn’t erase something you copied afterwards. In the Mac, Windows and Linux app, when you add a verification code or import from Google Authenticator and press “Use image from clipboard”, the app reads the image on the clipboard once, at that moment, and decodes the QR code in it on the device; the image isn’t saved or sent anywhere. If you press “Clear clipboard”, it checks that the clipboard still holds that image and clears it. The app reads the clipboard for nothing else. On iPhone and iPad it doesn’t read the clipboard at all: it only checks whether anything has been copied since.',
              '**Installed browsers (Android):** while the vault is open, the app checks which installed browsers have their own autofill setting (such as Chrome’s “Autofill using another service”) and whether it’s on, to show them in Settings › Permissions. When filling in another app, it checks that app’s signature, so an account goes only to the app it belongs to; before it asks you to trust a browser or link an entry to an app, it also shows which store installed that app. This information doesn’t leave the device.',
              '**Battery and system settings (Android):** so that the “Background sync” row in Settings › Permissions opens the right page, the app checks whether the phone has Android’s battery settings pages and the manufacturer’s power manager (Xiaomi, Huawei, Honor). So that a note in Settings doesn’t ask for something you can’t do, it also checks whether the web view can be updated from the Play Store (whether the Play Store is installed). This information doesn’t leave the device.',
            ],
          },
        ],
      },
      {
        id: 'sync',
        heading: 'Sync',
        blocks: [
          {
            kind: 'p',
            text: 'Your devices sync the vault with each other directly, without any server of ours. Every message is sealed to the receiving device’s public key (ECDH P-256) and the sender is authenticated with both devices’ long-term keys: only the receiving device can open it, and no other device can write a message in the sender’s name.',
          },
          {
            kind: 'ul',
            items: [
              '**On the same network:** your devices find each other with Bonjour (mDNS, `_codeyzer._tcp`) and connect directly. Codeyzer Pass puts no device name, ID or key in its network announcement. This traffic doesn’t leave your local network.',
              '**iCloud (iPhone, iPad, Mac):** away from home, sealed messages wait in the app’s hidden box in your iCloud account’s private database (CloudKit) and are deleted once the receiving device has processed them. If the receiving device’s vault is locked, a message isn’t deleted when picked up but marked “received” (that’s how the sending device knows it arrived) and deleted once the vault is unlocked; Apple can see when it was marked and deleted, which roughly shows when that device’s vault was unlocked. Apple stores the messages but can’t open them; iCloud is covered by [Apple’s privacy policy]({applePrivacy}). Turn it off with Settings › Sync › “Sync from anywhere with iCloud”.',
              '**Google Drive (optional):** only if you turn it on; details below.',
            ],
          },
          {
            kind: 'p',
            text: 'The QR code scanned to pair a new device and the security code compared on both screens also stay between your devices.',
          },
        ],
      },
      {
        id: 'google',
        heading: 'Google user data (Google Drive)',
        blocks: [
          {
            kind: 'p',
            text: 'If you turn on Settings › Sync › “Sync from anywhere with Google Drive”, Codeyzer Pass asks your Google account for access to the **hidden app folder** in your Drive (the `drive.appdata` permission). This permission covers only the app’s own folder: your other files and folders in Drive are invisible to the app. If you don’t turn it on, no request is ever sent to Google.',
          },
          {
            kind: 'table',
            head: ['Topic', 'Details'],
            rows: [
              ['Data accessed', 'The app’s own files in its hidden Drive folder, and the connected account’s e-mail address.'],
              [
                'How it is used',
                'The app writes sealed sync messages for your devices to the folder, plus a small marker showing that this device reads from Drive; messages are deleted once the receiving device has processed them. If the receiving device’s vault is locked, a message isn’t deleted when picked up: its type label is changed to “received” (that’s how the sending device knows it arrived) and it is deleted once the vault is unlocked. Each message is labelled with the IDs of the receiving and sending devices (not their names, but random-looking values derived from their keys): Google can see which device sent a message to which, when, and how big it was, and when a message picked up while locked was marked and deleted (that is, roughly when that device’s vault was unlocked), not what’s inside. The e-mail address is used only to show in Settings which account is connected.',
              ],
              [
                'How it is stored',
                'Messages stay in your Drive until the receiving device has processed them (a message picked up while its vault was locked, until that vault is unlocked). The sign-in tokens Google issues are stored only on that device: in the keychain on iPhone and iPad, in Google Play services on Android, and encrypted by the operating system on computers.',
              ],
              [
                'Sharing',
                'Never shared with anyone, never sent to us, never sold, and never used for advertising or to train AI models. Because the messages are sealed, neither Google nor we can read them.',
              ],
              [
                'Deletion',
                'When you disconnect, the app deletes its marker and this device’s box from the folder and this device’s Google access; your other devices stay connected. You can remove the permission from all your devices at any time on your [Google Account’s third-party connections]({googleConnections}) page.',
              ],
            ],
          },
          {
            kind: 'p',
            text: 'Codeyzer Pass’s use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy]({googleUserDataPolicy}), including the Limited Use requirements.',
          },
        ],
      },
      {
        id: 'connections',
        heading: 'Where the app connects',
        blocks: [
          { kind: 'p', text: 'Codeyzer Pass connects only to the following and sends requests to no other address:' },
          {
            kind: 'ul',
            items: [
              '**Your paired devices**, on the same local network.',
              '**Apple iCloud**, on Apple devices, if iCloud sync is on.',
              '**Google** (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), only if you connected Google Drive.',
              '**GitHub** (`api.github.com`, `github.com`, and `release-assets.githubusercontent.com` for files), for updates. In the Mac, Windows and Linux apps, the list of releases is checked at startup and every 6 hours, and a new version is fetched only when you choose. In the iPhone, iPad and Android apps, a small file listing the versions live in the stores is fetched when the app opens or you come back to it, at most every 12 hours (only `github.com` and `release-assets.githubusercontent.com`; the file holds nothing but version numbers); the store installs the update. On Android, if you installed the app from somewhere other than Google Play or AppGallery, this check never runs. When Settings › About › “Check for updates automatically” is off, the app connects only when you check. Nothing is checked before a vault is set up on the device, so the welcome screen, where you accept this policy, makes no request. As with any request, GitHub sees your IP address and the requested file (on desktop, platform and version); requests carry no account, cookie or device-specific identifier, and nothing from your vault.',
              '**The websites in your entries**, to show their icons. Icons come straight from the website itself, not from an intermediary service: only the site’s home page and icon file are requested; no path, query or cookie is sent, and only public addresses are contacted. As with any visit, the website sees your IP address. The Chrome extension makes no such requests; it takes icons from Chrome’s own cache. With Settings › General › “Show site icons” turned off, that device sends none of these requests; the setting is separate on each device.',
              '**Codeyzer’s feedback server** (`feedback.codeyzer.com`), only when you send feedback from the Mac, Windows or Linux app (see “Feedback” below). The app never connects to it otherwise.',
            ],
          },
          {
            kind: 'p',
            text: 'There is no telemetry, analytics or other service. You can verify this yourself with a network monitor such as Little Snitch or LuLu.',
          },
          {
            kind: 'p',
            text: '**Store ratings (iPhone, iPad, Android):** after you have used the app for a while, at a moment when something went well (for example when you save an item) and rarely, the app asks your store to open its own rating prompt: the App Store, Google Play or AppGallery (whichever you installed it from). The store decides whether to show it. The app connects nowhere for this; your rating and review go straight to the store, and the app sees neither them nor whether the prompt was shown, and nothing comes to us. The counters that decide when to ask (how many days the app was used, when it last asked) stay on that device only.',
          },
        ],
      },
      {
        id: 'permissions',
        heading: 'Permissions',
        blocks: [
          {
            kind: 'table',
            head: ['Permission', 'Why'],
            rows: [
              [
                'Camera',
                'Only on phones, and only to scan QR codes: pairing a new device, adding a verification code, moving codes from Google Authenticator. The image is processed on the device and is never saved or sent. The Mac, Windows and Linux apps don’t use the camera or ask for camera access.',
              ],
              [
                'Local network',
                'To find your paired devices on the same network and sync with them. On Windows, this asks the firewall to allow incoming connections.',
              ],
              [
                'Face ID, Touch ID, fingerprint, Windows Hello',
                'To unlock the vault. The operating system performs the check; your biometric data is never given to the app.',
              ],
              [
                'Administrator rights (installing and updates on Windows, updates on Linux)',
                'On Windows the app installs into Program Files: installing and every update ask for administrator approval in a User Account Control prompt. On Linux the system’s package manager installs the update package; for this, your desktop’s password window (polkit) asks for administrator rights. The system asks for the approval and the password; the app never sees the password.',
              ],
              [
                'iCloud and background refresh',
                'On Apple devices, to pick up messages that arrive while you’re away from home. A silent iCloud notification wakes the app when a new message arrives; nothing is shown on screen.',
              ],
              [
                'AutoFill',
                'If you choose Codeyzer Pass in the system settings, the website or app of the login field you tap is passed to the app, and matching accounts are suggested. Only the website and username are added to the system’s suggestion list, never the password. On Android, if you tap “Save” for a password you typed in another app or on a web page, it waits encrypted with this device’s key alone until your vault is unlocked, then it’s added to the vault; it’s never sent anywhere.',
              ],
              [
                'Background work on Android',
                'To pick up pending sync messages while the app is closed (`RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `FOREGROUND_SERVICE`: Android’s job scheduler).',
              ],
              [
                '`READ_USER_DICTIONARY` on Android',
                'Only to read Chrome’s autofill setting; Chrome shares that setting only with apps holding this permission. Your user dictionary is never read.',
              ],
              [
                'Starting at sign-in on computers',
                'If you choose to (Settings › Desktop › Open at login), so the Chrome extension and your other devices can always find the vault.',
              ],
              [
                'Notifications (on the computer)',
                'Only when a new browser wants to connect, so you don’t miss the approval window: the notification shows the browser’s name and the security code you compare on both screens. The operating system shows it and nothing is sent anywhere; a Mac may ask for permission at the first notification, and the approval window opens even if you don’t allow it.',
              ],
            ],
          },
        ],
      },
      {
        id: 'extension',
        heading: 'Chrome extension',
        blocks: [
          {
            kind: 'ul',
            items: [
              'The extension doesn’t keep the vault. It talks only to the Codeyzer Pass app on the same computer through Chrome’s native messaging and never connects to the internet. The first connection asks for your approval in the app on your computer.',
              'It reads the forms on the pages you open to find and fill login fields, which is why it asks to run on all websites. Page contents are never sent anywhere.',
              'To offer to save a password after you sign in to a site, it keeps the username and password you entered in Chrome’s in-memory storage for at most two minutes; if you save, they go to the vault on your computer, otherwise they are discarded.',
              'Chrome’s storage holds only the key that pairs the extension with the app on your computer and your “don’t ask on this site” list.',
              'The app on your computer keeps, on that computer only, the name and connection time of each browser you connect (a hash of the pairing key, not the key itself) and just the last time an unconnected extension reached it (so the vault screen suggests connecting the extension rather than installing it; anything older than 30 days is ignored). None of this is sent anywhere, and it’s removed when you delete the vault on this device.',
              'If you press the button for it, it asks for permission to turn off Chrome’s own password saving and form autofill.',
              'The information the extension reads from pages is used only to fill and save your passwords; it is never sold, used for advertising or transferred to anyone.',
            ],
          },
        ],
      },
      {
        id: 'backup',
        heading: 'Backup, import and clipboard',
        blocks: [
          {
            kind: 'ul',
            items: [
              'An encrypted backup is a single file encrypted with a password you choose, saved only where you choose. It never comes to us and can’t be opened without its password.',
              '**Importing passwords from your browser:** if you choose the passwords file (CSV) your browser (Chrome, Brave, Edge, Safari) exported, the app reads it only on that device, in memory; the file’s contents are never sent anywhere and the app doesn’t write a copy of it. Only the new items you confirm are added to your vault. The passwords in the browser’s file are not encrypted: we remind you to delete the file when the import is done.',
              'A password you copy is cleared from the clipboard after the time you choose and when the vault locks. On iPhone, iPad and Mac it stays on that device’s clipboard only and doesn’t move to your other Apple devices; on Windows it stays out of clipboard history and the cloud clipboard; on Android it’s marked as sensitive. In the Chrome extension, the app on your computer does the copying.',
            ],
          },
        ],
      },
      {
        id: 'deletion',
        heading: 'Retention and deletion',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Your entries stay on your devices until you delete them. When you delete an entry, the deletion syncs to your other devices as well; on each device the deleted entry stays in Settings › Backup and import › Recently deleted for 30 days, encrypted with the vault’s key, and is then deleted automatically. You can restore it from there or delete it permanently right away.',
              'Settings › This device › “Delete the vault on this device” removes your vault from that device without touching your other devices.',
              'When you remove a device from the device list, its box in iCloud and Google Drive is deleted too.',
              'Messages in iCloud and Google Drive are deleted once the receiving device has processed them (a message it picked up while locked, once its vault is unlocked). You can delete anything left over in iCloud’s storage management and in Google Drive’s settings under “Manage apps” (“Delete hidden app data”).',
              'Apart from feedback and e-mails you send us, we keep no record about you. To have them deleted or get a copy, write to [{supportEmail}]({supportMailto}).',
            ],
          },
        ],
      },
      {
        id: 'website',
        heading: 'Website',
        blocks: [
          {
            kind: 'p',
            text: 'This section covers only this website, pass.codeyzer.com. **The Codeyzer Pass apps and the Chrome extension contain no analytics;** the website’s visit measurement learns nothing about how you use the app.',
          },
          {
            kind: 'p',
            text: 'The website is hosted on Cloudflare, which processes connection data (such as your IP address) to serve the site and protect it from attacks; this is covered by [Cloudflare’s privacy policy]({cloudflarePrivacy}). The website shows no ads and uses no fonts from other sites. Your browser remembers the language you pick in the language menu and your measurement choice; these aren’t cookies, they stay in your browser’s storage and are never sent anywhere.',
          },
          {
            kind: 'p',
            text: '**Visit measurement runs only if you consent.** The first time you open the website, a bar at the bottom of the page asks whether to allow Google Analytics; “Decline” and “Accept” carry equal weight. You can use the website without choosing: nothing is measured unless you accept. If you don’t consent, or scripts are turned off in your browser, the Google Analytics code never loads, no request goes to Google and no cookie is stored. If you consent, Google Analytics collects:',
          },
          {
            kind: 'ul',
            items: [
              'The pages you view, the time spent on a page and how far it was scrolled, where you came from (the referring site and campaign tag) and clicks on links that lead out of the site.',
              'Browser, operating system, device type, screen size and language.',
              'Approximate location: the country and city derived from your IP address. Google Analytics doesn’t log or store IP addresses.',
              'A random visitor ID stored in your browser with two cookies that belong only to this website (table below). This ID isn’t matched to your name, your e-mail address or anything in the app.',
            ],
          },
          {
            kind: 'table',
            head: ['Cookie', 'Purpose and duration'],
            rows: [
              ['`_ga`', 'A random ID that tells visitors apart. 2 years from the last visit.'],
              ['`_ga_<ID>`', 'Keeps the state of the session. 2 years from the last visit.'],
            ],
          },
          {
            kind: 'p',
            text: '**Legal basis:** Measurement relies solely on your consent: explicit consent under Türkiye’s data protection law (KVKK, Article 5(1)) and consent under the GDPR (Article 6(1)(a)). Storing the cookies in your browser also requires your consent. Not consenting doesn’t limit your use of the website in any way.',
          },
          {
            kind: 'p',
            text: '**Google’s role:** For this measurement, the data controller is **{developerName}**, the developer of Codeyzer Pass; Google is the processor that provides Google Analytics on the developer’s behalf under Google’s data processing terms. Ad personalization, Google signals and data sharing with Google are turned off; the data isn’t used for advertising or sold to anyone. The data may be processed on Google’s servers in other countries, including the United States; for transfers from the EU, Google LLC is certified under the EU-U.S. Data Privacy Framework. Details: [how Google uses information from sites that use its services]({googlePartnerSites}).',
          },
          {
            kind: 'p',
            text: '**Retention:** Detailed visit data is kept in Google Analytics for 2 months and then deleted; aggregate figures such as daily visit counts may stay in reports longer. The cookies stay in your browser for the period above or until you withdraw your consent.',
          },
          {
            kind: 'p',
            text: '**Withdrawing consent:** You can change your choice at any time with **Cookie preferences** at the bottom of the page. If you withdraw your consent, measurement stops and the Google Analytics cookies are deleted from your browser; data collected earlier is deleted when the period above ends. Clearing the website’s data in your browser also resets your choice; the website asks again on your next visit.',
          },
          {
            kind: 'p',
            text: '**Your rights:** Under Article 11 of the KVKK and the GDPR, you have the right to learn whether your data is processed, to access it, to have it corrected or deleted and to object to its processing; send your request to [{supportEmail}]({supportMailto}). Because measurement records aren’t linked to your name, we may not be able to match them to you; withdrawing your consent and deleting the cookies is the quickest way. You can also lodge a complaint with Türkiye’s Personal Data Protection Authority or with the data protection authority in your country.',
          },
        ],
      },
      {
        id: 'children',
        heading: 'Children',
        blocks: [{ kind: 'p', text: 'Codeyzer Pass collects no personal data on its own from anyone, including children; only feedback someone chooses to send reaches us.' }],
      },
      {
        id: 'feedback',
        heading: 'Feedback',
        blocks: [
          {
            kind: 'p',
            text: 'In the Mac, Windows and Linux apps, Settings › Support › “Send feedback” lets you write to us from inside the app. Data is sent **only when you press Send**:',
          },
          {
            kind: 'ul',
            items: [
              'The text you write.',
              'Your e-mail address: optional, only if you want a reply.',
              'A screenshot: optional, only if you add one yourself. The app never captures your screen on its own; you see the image you added before sending and can remove it. The image is scaled down and re-encoded, which strips extra data such as location and device details.',
              'The app’s version and language, and which operating system you use and its version.',
            ],
          },
          {
            kind: 'p',
            text: '**Nothing** from your vault, your device list or your settings is sent. If you add a screenshot, check before sending that it shows no password or anything else you don’t want others to see.',
          },
          {
            kind: 'p',
            text: '**Where it goes:** your feedback travels over an encrypted connection (HTTPS), through Cloudflare, to the developer’s own server: `feedback.codeyzer.com`. Your IP address isn’t recorded; it’s used only in the server’s memory to limit abuse. Cloudflare processes connection data, covered by [Cloudflare’s privacy policy]({cloudflarePrivacy}). Feedback is never shared, sold or used for advertising. If it can’t be sent, the app doesn’t save it anywhere: what you wrote stays in the window so you can try again.',
          },
          {
            kind: 'p',
            text: '**Retention:** we keep your feedback as long as needed to reply to it and improve the app; to have it deleted, write to [{supportEmail}]({supportMailto}) and we’ll delete it.',
          },
          {
            kind: 'p',
            text: '**On phones** (iPhone and Android) the app sends no feedback: Settings › Support › “Email us” opens your email app with the recipient, the subject, the app’s version and the operating system’s name already filled in. You send the email yourself; what reaches us is described below, under “Support e-mails”.',
          },
        ],
      },
      {
        id: 'support-mail',
        heading: 'Support e-mails',
        blocks: [
          {
            kind: 'p',
            text: 'If you e-mail us, we use your address and message only to reply to you and never share them. Your message is stored on our e-mail provider’s servers; just write to us if you want it deleted. Never send us your passwords, backup file or a screenshot of your vault.',
          },
        ],
      },
      {
        id: 'changes',
        heading: 'Changes',
        blocks: [
          {
            kind: 'p',
            text: 'If the app starts processing new data, connecting to a new address or asking for a new permission, this page is updated beforehand; the date is shown at the top.',
          },
        ],
      },
      {
        id: 'contact',
        heading: 'Contact',
        blocks: [
          {
            kind: 'p',
            text: 'Codeyzer Pass is developed by **{developerName}**. For any question about this policy or your privacy, write to us: [{supportEmail}]({supportMailto}).',
          },
        ],
      },
    ],
  },

  support: {
    meta: {
      title: 'Support · Codeyzer Pass',
      description:
        'Codeyzer Pass support: reach us by e-mail. What to do when your devices don’t find each other, autofill doesn’t show up or you lose a device.',
    },
    h1: 'Support',
    lead: 'E-mail us with any question or problem about Codeyzer Pass. Solutions to the most common situations are below.',
    contact: {
      title: 'Write to us',
      note: 'You can write in English or Turkish. Tell us your device, its operating system version and what happened. Never send your passwords, backup file or a screenshot of your vault; we will never ask for them.',
    },
    sections: [
      {
        id: 'pairing',
        heading: 'My devices don’t find each other',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Both devices must be on the same Wi-Fi network. Guest networks and the client isolation setting of some routers stop devices from seeing each other.',
              'On iPhone and Mac, local network access must be allowed: on iPhone in Settings › Privacy & Security › Local Network, on Mac in System Settings › Privacy & Security › Local Network.',
              'On Windows, the firewall must allow the app’s incoming connections.',
              'In the app, Settings › Permissions shows the permissions that stop sync and opens the right setting when tapped.',
            ],
          },
        ],
      },
      {
        id: 'away',
        heading: 'It doesn’t sync when I’m away from home',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Between iPhone, iPad and Mac: the devices must be signed in to iCloud with the same Apple Account, with Settings › Sync › “Sync from anywhere with iCloud” turned on. If your iCloud storage is full, the app warns you in Settings › Permissions.',
              'With Android and Windows devices: on every device, turn on Settings › Sync › “Sync from anywhere with Google Drive” with the same Google account.',
              'To see which devices an entry has reached, tap the sync label in the entry’s details.',
            ],
          },
        ],
      },
      {
        id: 'autofill',
        heading: 'Autofill doesn’t show up',
        blocks: [
          {
            kind: 'ul',
            items: [
              'iPhone and iPad: turn on Codeyzer Pass in Settings › General › AutoFill & Passwords.',
              'Android: choose Codeyzer Pass as your autofill service. In Chrome, also select Settings › Autofill services › “Autofill using another service”. In the app, Settings › Permissions › Autofill takes you to these settings.',
              'Mac: turn on Codeyzer Pass in System Settings › General › AutoFill & Passwords.',
              'Chrome extension: Codeyzer Pass must be running on your computer; the first time the extension connects, the app asks for approval. If you just installed the extension, reload your open tabs.',
            ],
          },
        ],
      },
      {
        id: 'lost-device',
        heading: 'I lost a device',
        blocks: [
          {
            kind: 'ul',
            items: [
              'On another device with an open vault, pick the lost device under Devices and tap **Remove from list**: it stops receiving new passwords, and its box in iCloud and Google Drive is deleted.',
              'The passwords the lost device has seen stay on it; we recommend changing the passwords of your important accounts on their websites.',
              'Your vault stays on your other devices; add your new phone with a QR code.',
            ],
          },
        ],
      },
      {
        id: 'unlock',
        heading: 'The vault won’t unlock',
        blocks: [
          {
            kind: 'p',
            text: 'Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault. If you remove your device’s password or screen lock, the operating system deletes the vault’s key too; the app tells you so on the lock screen.',
          },
          {
            kind: 'p',
            text: 'In that case, delete the vault from that device and add it again from another device with an open vault, or restore it from your encrypted backup.',
          },
        ],
      },
      {
        id: 'backup',
        heading: 'Backing up and restoring',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Settings › Backup and import › **Create encrypted backup** saves the whole vault to a single file encrypted with a password you choose. If you forget that password, the backup can’t be opened, not even by us.',
              'To restore, choose **Restore from backup** on first launch or in Settings › Backup and import, then give the file and its password.',
              'You can open your backup without the app too: the app saves the backup opener next to your backup (after a backup, **Save opener too**, or Settings › Backup and import › **Save the backup opener**). The opener is a single file that runs in your browser: it doesn’t connect to the network; it opens the backup with its password, shows your entries and two-factor codes on screen only, and writes nothing out.',
            ],
          },
        ],
      },
      {
        id: 'delete',
        heading: 'I want to delete my data',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Settings › This device › **Delete the vault on this device** removes your vault from that device. Once you delete it from all your devices, your vault is gone completely.',
              'Messages in iCloud and Google Drive are deleted once the receiving device has processed them. You can delete anything left over in iCloud’s storage management and in Google Drive’s settings under “Manage apps”.',
              'We keep no record about you. Details: [Privacy policy]({privacyPath}).',
            ],
          },
        ],
      },
      {
        id: 'security',
        heading: 'Reporting a security issue',
        blocks: [
          {
            kind: 'p',
            text: 'If you found a security vulnerability, please report it to [{supportEmail}]({securityMailto}) with “Security” in the subject line before sharing it anywhere public. Include the affected version and platform, the steps to reproduce it and its impact. We reply within 7 days; details aren’t shared until a confirmed issue is fixed. The same contact details are in this site’s [security.txt]({securityTxtPath}) file.',
          },
        ],
      },
    ],
  },
};
