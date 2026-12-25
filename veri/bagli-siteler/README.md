# Linked sites

Sites that share one account system (for example `steampowered.com` and `steamcommunity.com`). Codeyzer Pass suggests a saved account on a linked site and shows the account's own site next to it.

- `shared-credentials.json`: Apple's list, unchanged, from [apple/password-manager-resources](https://github.com/apple/password-manager-resources) (`quirks/shared-credentials.json`).
- `LICENSE.md`: its MIT license (Copyright Apple Inc.).
- `kaynak.json`: the commit and date the list was taken from.

The app never downloads the list: it is built into each app. `node scripts/bagli-siteler.mjs` converts it to registrable domains and writes the copies the apps read (`src/app/linkedSitesList.json`, `android/app/src/main/assets/linked_sites.json`, `apple/Sources/CodeyzerKasa/BagliSitelerListesi.swift`); `--indir` first downloads the latest version. A test checks that the copies match this folder. Details: `dokumanlar/CHROME_EKLENTISI.md` 6.15.

# Bağlı siteler

Aynı hesap sistemini paylaşan siteler (örneğin `steampowered.com` ve `steamcommunity.com`). Codeyzer Pass kayıtlı hesabı bağlı sitede de önerir ve yanında hesabın kendi sitesini gösterir.

- `shared-credentials.json`: Apple'ın listesi, değiştirilmeden, [apple/password-manager-resources](https://github.com/apple/password-manager-resources) deposundan (`quirks/shared-credentials.json`).
- `LICENSE.md`: listenin MIT lisansı (Copyright Apple Inc.).
- `kaynak.json`: listenin alındığı commit ve tarih.

Uygulama listeyi hiç indirmez: liste her uygulamanın içindedir. `node scripts/bagli-siteler.mjs` onu kayıt edilebilir alan adlarına çevirir ve uygulamaların okuduğu kopyaları yazar (`src/app/linkedSitesList.json`, `android/app/src/main/assets/linked_sites.json`, `apple/Sources/CodeyzerKasa/BagliSitelerListesi.swift`); `--indir` önce son sürümü indirir. Bir test kopyaların bu klasörle aynı olduğunu denetler. Ayrıntı: `dokumanlar/CHROME_EKLENTISI.md` 6.15.
