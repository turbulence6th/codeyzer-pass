// Lisans bildiriminin npm'den gelmeyen platform bileşenleri (ARAYUZ_KURALLARI.md 5.10). Kilit dosyasında olmadıkları için
// elle yazılır; adlar ürünlerin kendi adıdır (çevrilmez), açıklamayı arayüz `where`'e ve `file`'a göre kendi dilinde yazar.
//   where: 'android' | 'desktop' | 'mobile' (iPhone ve Android) | 'all' (bütün uygulamalar ve eklenti).
//   file:  lisans metni bu adla uygulamanın paketinde gelir (electron-builder: Mac'te Contents/Resources'ta, Windows ve
//          Linux'ta çalıştırılabilir dosyanın yanında); bildirim metni tekrarlamaz.
//   url:   koşullar ya da kaynak; text: bileşenin kendi bildirimi. Kendi metni ve paketteki dosyası olmayanın lisansının
//          metni bildirime bir kez girer (licenseTexts; Apache-2.0'ınki bu klasörde, apache.org'un metni); metni de adresi
//          de olmayan bileşen hatadır.
//   maven: Android'de bileşenin Gradle grupları: uygulamanın ve Capacitor modüllerinin build.gradle'ındaki her bağımlılık
//          bir bileşene düşmeli (kapsam.test.mjs). Gradle'ın geçişli bağımlılıkları (Guava, Dagger gibi, çoğu
//          Apache 2.0) tek tek yazılmaz: Apache 2.0'ın metni bildirimde.
// iOS'ta Capacitor ve eklentilerinin yerel kodu npm paketlerindedir (@capacitor/ios), kayıtları npm'den gelir; Swift paketi
// (apple/) dış bağımlılık kullanmaz.
import { readFileSync } from 'node:fs';

export const COMPONENTS = [
  { name: 'Electron', license: 'MIT', where: 'desktop', file: 'LICENSE.electron.txt' },
  // Chromium'un kendi lisansı BSD-3-Clause; içindeki bütün üçüncü taraf yazılımların lisansları aynı dosyada
  { name: 'Chromium', license: 'BSD-3-Clause', where: 'desktop', file: 'LICENSES.chromium.html' },
  {
    name: 'AndroidX',
    license: 'Apache-2.0',
    where: 'android',
    copyright: 'Copyright The Android Open Source Project',
    maven: ['androidx.'],
  },
  {
    name: 'Kotlin',
    license: 'Apache-2.0',
    where: 'android',
    copyright: 'Copyright JetBrains s.r.o. and Kotlin Programming Language contributors',
    maven: ['org.jetbrains.kotlin', 'org.jetbrains.kotlinx'],
  },
  // Android'de Gradle'dan (org.apache.cordova:framework), iPhone'da @capacitor/ios'un içindeki CapacitorCordova
  {
    name: 'Apache Cordova',
    license: 'Apache-2.0',
    where: 'mobile',
    copyright: 'Copyright The Apache Software Foundation',
    maven: ['org.apache.cordova'],
  },
  {
    name: 'Google Play services',
    license: 'Android Software Development Kit License',
    where: 'android',
    url: 'https://developer.android.com/studio/terms',
    maven: ['com.google.android.gms'],
  },
  // Mağaza değerlendirmesi, Google Play'den kurulanda (plugins/StoreReviewPlugin; ANDROID_UYGULAMASI.md 14.6, 25 Aralık 2026)
  {
    name: 'Google Play In-App Review',
    license: 'Play Core Software Development Kit Terms of Service',
    where: 'android',
    url: 'https://developer.android.com/guide/playcore/license',
    maven: ['com.google.android.play'],
  },
  // QR okuyucu (qr/QrScannerActivity): ML Kit'in yerine, 2 Aralık 2026 (kullanım ölçümü göndermez)
  { name: 'zxing-cpp', license: 'Apache-2.0', where: 'android', url: 'https://github.com/zxing-cpp/zxing-cpp', maven: ['io.github.zxing-cpp'] },
  // Kayıt edilebilir alan adının listesi: tldts'in içinde (her uygulama ve eklenti), Android'in ve Apple'ın otomatik doldurma
  // uzantılarında kopyası (scripts/android-listeleri.mjs). MPL 2.0'ın Exhibit A bildirimi metin yerine adres verir.
  {
    name: 'Public Suffix List',
    license: 'MPL-2.0',
    where: 'all',
    text: 'This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.',
    url: 'https://publicsuffix.org/list/',
  },
  // Bağlı siteler (CHROME_EKLENTISI.md 6.15): Apple'ın listesi her uygulamanın içinde (scripts/bagli-siteler.mjs kopyaları
  // yazar). MIT bildirimi lisans dosyasının kendisidir.
  {
    name: 'Apple Password Manager Resources',
    license: 'MIT',
    where: 'all',
    text: readFileSync(new URL('../../veri/bagli-siteler/LICENSE.md', import.meta.url), 'utf8').trim(),
    url: 'https://github.com/apple/password-manager-resources',
  },
];
