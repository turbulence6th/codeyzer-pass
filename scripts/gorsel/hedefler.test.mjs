// @vitest-environment node
// Hedeflerin ölçüleri mağaza aracının kendi kurallarından geçer (aynı denetim yüklemeden önce de çalışır): görseller
// üretilmeden, yalnız başlıkları taşıyan sahte PNG ve JPEG dosyalarıyla (araç görüntüyü çözmez, başlığını okur).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { collectAssets as collectAppGallery, parseListing as parseAppGallery } from '../magaza/appGallery.mjs';
import { parseListing as parseAppStore } from '../magaza/appStore.mjs';
import { collectAssets as collectGooglePlay, KINDS, parseListing as parseGooglePlay } from '../magaza/googlePlay.mjs';
import { localeOf } from '../magaza/ortak.mjs';
import { captionFor } from './basliklar.mjs';
import { DEVICES } from './cihazlar.mjs';
import { LANGS, LOCALES, SETS, shotFile, shotsFor, SITE_IMAGES, siteImagePath, WORLDS } from './hedefler.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const doc = (name) => readFileSync(path.join(ROOT, 'magaza', name), 'utf8');

/** Yalnız başlığı olan PNG (renk türü 2: alfasız RGB). */
function fakePng(width, height) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 2;
  return buf;
}

/** Yalnız SOF0 başlığı olan JPEG. */
function fakeJpeg(width, height) {
  const buf = Buffer.alloc(24);
  Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]).copy(buf, 0);
  buf.writeUInt16BE(height, 7);
  buf.writeUInt16BE(width, 9);
  return buf;
}

let work;
afterEach(() => work && rmSync(work, { recursive: true, force: true }));

function writeSet(root, store, set, lang) {
  const dir = path.join(root, store, LOCALES[store][lang], set.dir);
  mkdirSync(dir, { recursive: true });
  set.shots.forEach((shot, index) => writeFileSync(path.join(dir, shotFile(index, shot, set.format)), set.format === 'jpg' ? fakeJpeg(...set.canvas) : fakePng(...set.canvas)));
}

describe('mağaza klasörleri', () => {
  it('dil klasörleri mağaza belgelerinin dilleridir', () => {
    expect(Object.keys(parseAppStore(doc('app-store.md')).locales).sort()).toEqual(LANGS.map((lang) => LOCALES['app-store'][lang]).sort());
    expect(Object.keys(parseGooglePlay(doc('google-play.md')).locales).sort()).toEqual(LANGS.map((lang) => LOCALES['google-play'][lang]).sort());
    expect(Object.keys(parseAppGallery(doc('appgallery.md')).locales).sort()).toEqual(LANGS.map((lang) => LOCALES.appgallery[lang]).sort());
    const chrome = doc('chrome-web-store.md')
      .split('\n')
      .filter((line) => line.startsWith('## '))
      .map(localeOf)
      .filter(Boolean);
    expect(chrome.sort()).toEqual(LANGS.map((lang) => LOCALES.chrome[lang]).sort());
  });

  it('Play’in kümeleri aracın kurallarından geçer (telefon 2–8, tabletler 16:9 ve 1–8, alfasız)', () => {
    work = mkdtempSync(path.join(os.tmpdir(), 'gorsel-test-'));
    for (const set of SETS.filter((s) => s.store === 'google-play')) {
      expect(KINDS[set.dir], set.dir).toBeDefined();
      expect(KINDS[set.dir].check({ width: set.canvas[0], height: set.canvas[1], alpha: false, size: 3 * 1024 * 1024, format: 'png' }), set.dir).toBeNull();
      for (const lang of LANGS) writeSet(work, 'google-play', set, lang);
    }
    const assets = collectGooglePlay(path.join(work, 'google-play'), LANGS.map((lang) => LOCALES['google-play'][lang]));
    expect(assets['en-US'].phoneScreenshots).toHaveLength(5);
    expect(assets['tr-TR'].sevenInchScreenshots).toHaveLength(4);
    expect(assets['tr-TR'].tenInchScreenshots).toHaveLength(4);
  });

  it('AppGallery kümesi aracın kurallarından geçer (3–8, 9:16, uzun kenar en çok 1920, tek yön)', () => {
    work = mkdtempSync(path.join(os.tmpdir(), 'gorsel-test-'));
    const [set] = SETS.filter((s) => s.store === 'appgallery');
    for (const lang of LANGS) writeSet(work, 'appgallery', set, lang);
    const assets = collectAppGallery(path.join(work, 'appgallery'), LANGS.map((lang) => LOCALES.appgallery[lang]));
    expect(assets['tr-TR'].screens.images).toHaveLength(set.shots.length);
    expect(set.maxBytes).toBeLessThan(2 * 1024 * 1024);
  });

  it('App Store: iPhone 6,9 inç ve iPad 13 inç ölçüleri (app-store.md), en çok 10 görsel', () => {
    const iphone = SETS.find((s) => s.store === 'app-store' && s.dir === 'iphone');
    const ipad = SETS.find((s) => s.store === 'app-store' && s.dir === 'ipad');
    expect(iphone.canvas).toEqual([1320, 2868]);
    expect([
      [2064, 2752],
      [2752, 2064],
    ]).toContainEqual(ipad.canvas);
    for (const set of [iphone, ipad]) expect(set.shots.length).toBeLessThanOrEqual(10);
  });
});

describe('kümeler ve dünyalar', () => {
  it('her karenin iki dilde başlığı var, cihazı tanımlı ve dünyası o cihazı çekiyor', () => {
    for (const set of SETS) {
      expect(DEVICES[set.device], set.device).toBeDefined();
      expect(shotsFor(set.world)[set.device], `${set.world}/${set.device}`).toEqual(expect.arrayContaining(set.shots));
      for (const lang of LANGS) for (const shot of set.shots) expect(() => captionFor(set.store, shot, lang)).not.toThrow();
    }
  });

  it('App Store dünyasında Android cihaz yok; ayrıntısı açılan kayıt kendi dünyasının örnek kasasında', () => {
    const devices = [WORLDS.apple.source, ...WORLDS.apple.join].map((d) => d.device);
    expect(devices.some((device) => DEVICES[device].look === 'android')).toBe(false);
    const sample = JSON.parse(readFileSync(path.join(ROOT, 'site/pass.codeyzer.com/scripts/ornek-kasa.json'), 'utf8'));
    for (const world of Object.values(WORLDS)) expect(sample.map((r) => r.metadata.serviceName)).toContain(world.detail);
    // App Store görüntüsünde açılan kaydın ayrıntısında "Android" yazan bağlı uygulama olmaz (2.3.10)
    expect(sample.find((r) => r.metadata.serviceName === WORLDS.apple.detail).metadata.android).toBeUndefined();
  });

  it('dosya adı sırayı taşır; sitenin İngilizce görselleri en/ altında', () => {
    expect(shotFile(0, 'kasa', 'png')).toBe('01-kasa.png');
    expect(shotFile(9, 'kodlar', 'jpg')).toBe('10-kodlar.jpg');
    expect(siteImagePath('mac-kasa', 'tr')).toBe('mac-kasa.webp');
    expect(siteImagePath('mac-kasa', 'en')).toBe('en/mac-kasa.webp');
    for (const { device, shot } of Object.values(SITE_IMAGES)) expect(shotsFor('site')[device]).toContain(shot);
  });
});
