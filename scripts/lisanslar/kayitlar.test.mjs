// @vitest-environment node
// Lisans bildiriminin saf kısmı (ARAYUZ_KURALLARI.md 5.10): kurgu kilit dosyası ve paket bilgileriyle; disk ve ağ yok.
import { describe, expect, it } from 'vitest';
import {
  authorOf,
  cleanText,
  compareVersions,
  componentRecords,
  isBuildOnly,
  isLicenseFile,
  licenseCounts,
  licenseOf,
  packageRecord,
  packageRecords,
  reachablePackages,
  rootsOf,
} from './kayitlar.mjs';

/** Kurgu kilit dosyası: yol → girdi (lockfileVersion 3'ün packages'ı). */
const lockOf = (packages) => ({ lockfileVersion: 3, packages: { '': { name: 'ornek' }, ...packages } });
const MIT = 'MIT License\n\nCopyright (c) Örnek\n\nPermission is hereby granted…';

describe('kökler', () => {
  it('kök paketin dependencies’i: derleme araçları ve tür bildirimleri hariç, sıralı', () => {
    const packageJson = {
      dependencies: { react: '^19', typescript: '^7', '@types/react': '^19', '@capacitor/cli': '^8', '@capacitor/core': '^8', tldts: '^7' },
      devDependencies: { vite: '^8', vitest: '^5' },
    };
    expect(rootsOf(packageJson, ['dependencies'])).toEqual(['@capacitor/core', 'react', 'tldts']);
  });

  it('masaüstü: ana süreç paketlendiği için devDependencies de; paketleyici, Electron ve derleyici hariç', () => {
    const packageJson = {
      devDependencies: { 'dns-packet': '5.6.1', electron: '45', 'electron-builder': '26', esbuild: '0.28', 'node-api-headers': '1', typescript: '7' },
    };
    expect(rootsOf(packageJson, ['dependencies', 'devDependencies'])).toEqual(['dns-packet']);
  });

  it('derleme araçları: liste ve @types/ öneki', () => {
    expect(isBuildOnly('@emotion/babel-plugin')).toBe(true);
    expect(isBuildOnly('@types/anything')).toBe(true);
    expect(isBuildOnly('@emotion/react')).toBe(false);
    expect(isBuildOnly('types')).toBe(false);
  });
});

describe('köklerden ulaşılan paketler (kilit dosyası)', () => {
  it('Node’un çözümlemesi: önce paketin kendi node_modules’u, sonra üst klasörler; aynı ad iki sürümle', () => {
    const lock = lockOf({
      'node_modules/a': { version: '1.0.0', dependencies: { b: '^2', c: '^1' } },
      'node_modules/a/node_modules/b': { version: '2.0.0', dependencies: { c: '^1' } },
      'node_modules/b': { version: '1.0.0' },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/d': { version: '1.0.0', dependencies: { b: '^1' } },
      'node_modules/kullanilmayan': { version: '1.0.0', dev: true },
    });
    expect(reachablePackages(lock, ['a', 'd'])).toEqual(['node_modules/a', 'node_modules/a/node_modules/b', 'node_modules/b', 'node_modules/c', 'node_modules/d']);
  });

  it('kapsamlı (scoped) paket ve iç içe kopyadan üst klasörlere çıkış', () => {
    const lock = lockOf({
      'node_modules/@s/a': { version: '1.0.0', dependencies: { x: '^1', '@s/b': '^1' } },
      'node_modules/@s/a/node_modules/x': { version: '1.0.0', dependencies: { '@s/b': '^1', y: '^1' } },
      'node_modules/@s/b': { version: '1.0.0', dependencies: { x: '^2' } },
      'node_modules/x': { version: '2.0.0' },
      'node_modules/y': { version: '1.0.0' },
      'node_modules/z': { version: '1.0.0' },
    });
    // @s/a kendi x kopyasını (1.0.0), @s/b kökteki x'i (2.0.0) alır; iç içe x'in @s/b'si ve y'si iki klasör yukarıda
    expect(reachablePackages(lock, ['@s/a'])).toEqual([
      'node_modules/@s/a',
      'node_modules/@s/a/node_modules/x',
      'node_modules/@s/b',
      'node_modules/x',
      'node_modules/y',
    ]);
  });

  it('derleme araçlarına inilmez: Emotion’un Babel eklentisi ve onun ağacı kümeye girmez, başka yoldan gelen girer', () => {
    const lock = lockOf({
      'node_modules/@emotion/react': { version: '11.14.0', dependencies: { '@emotion/babel-plugin': '^11', '@emotion/cache': '^11', '@babel/runtime': '^7' } },
      'node_modules/@emotion/babel-plugin': { version: '11.13.5', dependencies: { '@babel/runtime': '^7', 'babel-plugin-macros': '^3' } },
      'node_modules/babel-plugin-macros': { version: '3.1.0' },
      'node_modules/@emotion/cache': { version: '11.14.0' },
      'node_modules/@babel/runtime': { version: '7.27.1' },
      'node_modules/@types/react': { version: '19.0.0' },
      'node_modules/@mui/material': { version: '9.5.0', dependencies: { '@types/react-transition-group': '^4' } },
      'node_modules/@types/react-transition-group': { version: '4.4.12' },
    });
    expect(reachablePackages(lock, ['@emotion/react', '@mui/material'])).toEqual([
      'node_modules/@babel/runtime',
      'node_modules/@emotion/cache',
      'node_modules/@emotion/react',
      'node_modules/@mui/material',
    ]);
  });

  it('eş bağımlılık: zorunlusu izlenir, isteğe bağlısı izlenmez; kurulmamış isteğe bağlı bağımlılık atlanır', () => {
    const lock = lockOf({
      'node_modules/ui': {
        version: '1.0.0',
        peerDependencies: { react: '*', 'react-dom': '*', 'pigment-css': '*' },
        peerDependenciesMeta: { 'react-dom': { optional: true }, 'pigment-css': { optional: true } },
        optionalDependencies: { 'platform-binary': '1.0.0', fsevents: '2' },
      },
      'node_modules/react': { version: '19.3.1' },
      'node_modules/react-dom': { version: '19.3.1' },
      'node_modules/platform-binary': { version: '1.0.0', optional: true },
    });
    expect(reachablePackages(lock, ['ui'])).toEqual(['node_modules/platform-binary', 'node_modules/react', 'node_modules/ui']);
  });

  it('kilit dosyası kurulumla uyuşmuyorsa hata: kök ya da zorunlu bağımlılık yok, packages yok', () => {
    expect(() => reachablePackages(lockOf({}), ['react'])).toThrow(/kök paket kilit dosyasında yok: react/);
    const broken = lockOf({ 'node_modules/a': { version: '1.0.0', dependencies: { kayip: '^1' } } });
    expect(() => reachablePackages(broken, ['a'])).toThrow(/node_modules\/a → kayip/);
    expect(() => reachablePackages({ lockfileVersion: 1, dependencies: {} }, [])).toThrow(/packages yok/);
  });

  it('sonuç köklerin sırasından bağımsız ve sıralı', () => {
    const lock = lockOf({
      'node_modules/z': { version: '1.0.0', dependencies: { m: '1' } },
      'node_modules/m': { version: '1.0.0' },
      'node_modules/a': { version: '1.0.0', dependencies: { m: '1' } },
    });
    expect(reachablePackages(lock, ['z', 'a'])).toEqual(reachablePackages(lock, ['a', 'z']));
    expect(reachablePackages(lock, ['z', 'a'])).toEqual(['node_modules/a', 'node_modules/m', 'node_modules/z']);
  });
});

describe('lisans dosyaları ve metin', () => {
  it('LICENSE, LICENCE, UNLICENSE, COPYING ve NOTICE; uzantılı ya da ekli; başkası değil', () => {
    for (const name of ['LICENSE', 'license', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'Licence.md', 'LICENSE-MIT', 'LICENSE.APACHE', 'UNLICENSE', 'COPYING', 'COPYING.LESSER', 'NOTICE', 'NOTICE.txt']) {
      expect(isLicenseFile(name), name).toBe(true);
    }
    for (const name of ['README.md', 'licenses.json', 'package.json', 'CopyrightNotice.txt', 'CHANGELOG.md', 'notices']) {
      expect(isLicenseFile(name), name).toBe(false);
    }
  });

  it('metin olduğu gibi: yalnız BOM, CRLF, baştaki boş satırlar ve sondaki boşluk düzelir (girinti kalır)', () => {
    expect(cleanText('﻿\r\n\r\n   Apache License\r\n  Version 2.0\r\n\r\n')).toBe('   Apache License\n  Version 2.0');
    expect(cleanText('a\rb')).toBe('a\nb');
  });
});

describe('package.json alanları', () => {
  it('lisans: SPDX dizgisi, eski nesne ve dizi biçimleri; yoksa undefined', () => {
    expect(licenseOf({ license: 'MIT' })).toBe('MIT');
    expect(licenseOf({ license: ' (MIT OR Apache-2.0) ' })).toBe('(MIT OR Apache-2.0)');
    expect(licenseOf({ license: { type: 'BSD-3-Clause', url: 'https://…' } })).toBe('BSD-3-Clause');
    expect(licenseOf({ licenses: [{ type: 'MIT' }] })).toBe('MIT');
    expect(licenseOf({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('(MIT OR Apache-2.0)');
    expect(licenseOf({})).toBeUndefined();
    expect(licenseOf({ license: '' })).toBeUndefined();
  });

  it('yazar: dizgi olduğu gibi, nesne ad <e-posta> (adres) biçiminde; yoksa undefined', () => {
    expect(authorOf({ author: 'Örnek Kişi <ornek@example.com>' })).toBe('Örnek Kişi <ornek@example.com>');
    expect(authorOf({ author: { name: 'Örnek', email: 'ornek@example.com', url: 'https://example.com' } })).toBe('Örnek <ornek@example.com> (https://example.com)');
    expect(authorOf({ author: { name: 'Örnek' } })).toBe('Örnek');
    expect(authorOf({ author: { email: 'yalniz@example.com' } })).toBeUndefined();
    expect(authorOf({})).toBeUndefined();
  });
});

describe('paket kaydı', () => {
  it('ad, sürüm, SPDX lisansı ve lisans dosyasının metni; lisans dosyası olmayanlar okunmaz', () => {
    const record = packageRecord({
      packageJson: { name: 'react', version: '19.3.1', license: 'MIT', author: 'Meta' },
      files: [
        { name: 'LICENSE', text: `${MIT}\n` },
        { name: 'README.md', text: '# react' },
      ],
    });
    expect(record).toEqual({ name: 'react', version: '19.3.1', license: 'MIT', text: MIT });
  });

  it('birden çok dosya: lisanslar önce, NOTICE sonra, her biri adıyla', () => {
    const record = packageRecord({
      packageJson: { name: 'cift', version: '1.0.0', license: '(MIT OR Apache-2.0)' },
      files: [
        { name: 'NOTICE', text: 'Örnek Vakfı' },
        { name: 'LICENSE-MIT', text: 'MIT metni' },
        { name: 'LICENSE-APACHE', text: 'Apache metni' },
      ],
    });
    expect(record.text).toBe('LICENSE-APACHE\n\nApache metni\n\nLICENSE-MIT\n\nMIT metni\n\nNOTICE\n\nÖrnek Vakfı');
  });

  it('lisans dosyası olmayan paket: package.json’daki lisans ve yazar; boş dosya yok sayılır', () => {
    expect(packageRecord({ packageJson: { name: 'dosyasiz', version: '0.1.0', license: 'ISC', author: { name: 'Örnek Kişi' } }, files: [{ name: 'LICENSE', text: ' \n' }] })).toEqual({
      name: 'dosyasiz',
      version: '0.1.0',
      license: 'ISC',
      author: 'Örnek Kişi',
    });
    // Lisansı da yazarı da yoksa yalnız ad ve sürüm (üreteç uyarır)
    expect(packageRecord({ packageJson: { name: 'bos', version: '1.0.0' } })).toEqual({ name: 'bos', version: '1.0.0' });
  });

  it('adı ya da sürümü olmayan package.json hatadır', () => {
    expect(() => packageRecord({ packageJson: { version: '1.0.0' } })).toThrow();
    expect(() => packageRecord({ packageJson: { name: 'a' } })).toThrow();
  });

  it('kayıtlar: aynı ad ve sürüm bir kez, iki sürüm ayrı; ada sonra sürüme (sayı sayı) göre; girdinin sırasından bağımsız', () => {
    const info = (name, version) => ({ packageJson: { name, version, license: 'MIT' }, files: [{ name: 'LICENSE', text: `${name} ${version}` }] });
    const infos = [info('clsx', '2.1.1'), info('@mui/material', '9.5.0'), info('clsx', '10.0.0'), info('clsx', '2.1.1'), info('@babel/runtime', '8.1.2'), info('@babel/runtime', '7.27.1')];
    const records = packageRecords(infos);
    expect(records.map((record) => `${record.name}@${record.version}`)).toEqual([
      '@babel/runtime@7.27.1',
      '@babel/runtime@8.1.2',
      '@mui/material@9.5.0',
      'clsx@2.1.1',
      'clsx@10.0.0',
    ]);
    expect(packageRecords([...infos].reverse())).toEqual(records);
  });

  it('sürüm sırası: ön sürüm kendi sürümünden önce, sayılar sayı olarak', () => {
    const versions = ['10.0.0', '1.0.1', '1.0.0', '1.0.0-beta.2', '1.0.0-beta.10', '2.0.0'];
    expect([...versions].sort(compareVersions)).toEqual(['1.0.0-beta.2', '1.0.0-beta.10', '1.0.0', '1.0.1', '2.0.0', '10.0.0']);
  });

  it('lisans sayımı: çoktan aza, eşitse ada göre; lisansı olmayan ayrı', () => {
    expect(licenseCounts([{ license: 'MIT' }, { license: 'ISC' }, { license: 'MIT' }, { license: 'BSD-3-Clause' }, {}])).toEqual([
      ['MIT', 2],
      ['BSD-3-Clause', 1],
      ['ISC', 1],
      ['belirtilmemiş', 1],
    ]);
  });
});

describe('platform bileşenleri', () => {
  const APACHE = '\n   Apache License\n   Version 2.0\r\n';

  it('lisans metni bir kez ve paylaşılır; paketteki dosyası olanda, kendi metni olanda ve koşul adresinde metin girmez', () => {
    const { components, licenseTexts } = componentRecords(
      [
        { name: 'Electron', license: 'MIT', where: 'desktop', file: 'LICENSE.electron.txt' },
        { name: 'AndroidX', license: 'Apache-2.0', where: 'android', copyright: 'Copyright The Android Open Source Project', maven: ['androidx.'] },
        { name: 'Kotlin', license: 'Apache-2.0', where: 'android', maven: ['org.jetbrains.kotlin'] },
        { name: 'ML Kit', license: 'ML Kit Terms of Service', where: 'android', url: 'https://developers.google.com/ml-kit/terms' },
        { name: 'Public Suffix List', license: 'MPL-2.0', where: 'all', text: 'Exhibit A', url: 'https://publicsuffix.org/list/' },
      ],
      { 'Apache-2.0': APACHE, 'MPL-2.0': 'kullanılmaz' },
    );
    expect(licenseTexts).toEqual({ 'Apache-2.0': '   Apache License\n   Version 2.0' });
    expect(components).toEqual([
      { name: 'Electron', license: 'MIT', where: 'desktop', file: 'LICENSE.electron.txt' },
      { name: 'AndroidX', license: 'Apache-2.0', where: 'android', copyright: 'Copyright The Android Open Source Project' },
      { name: 'Kotlin', license: 'Apache-2.0', where: 'android' },
      { name: 'ML Kit', license: 'ML Kit Terms of Service', where: 'android', url: 'https://developers.google.com/ml-kit/terms' },
      { name: 'Public Suffix List', license: 'MPL-2.0', where: 'all', text: 'Exhibit A', url: 'https://publicsuffix.org/list/' },
    ]);
  });

  it('gösterecek bir şeyi olmayan bileşen hatadır: metni, dosyası, adresi yok ve lisansın metni verilmemiş', () => {
    expect(() => componentRecords([{ name: 'Bilinmeyen', license: 'Apache-2.0', where: 'android' }], {})).toThrow(/Bilinmeyen: Apache-2.0/);
    expect(() => componentRecords([{ name: 'Yersiz', license: 'MIT' }], {})).toThrow(/Yersiz/);
  });
});
