// @vitest-environment node
// Tanıtım videosunun senaryosu ve planı (video-senaryo.mjs, video.mjs): zamanlar sahnenin içinde kalır, dokunma ve vurgu o
// anda ekranda olan durumun ölçülen kutusunu bulur, her seslendirme satırının Türkçe altyazısı vardır; çekimin saat dilimi
// her saatte ekrana sabah 9'u yazdırır.
import { describe, expect, it } from 'vitest';
import { morningZone } from './video-cekim.mjs';
import { ADS, SHORTS } from './video-kisalar.mjs';
import { buildPlan, VIDEOS } from './video.mjs';
import { neededShots, SCENES, timeline, VIDEO, voiceLines } from './video-senaryo.mjs';

/** Senaryonun istediği her ekranı ve kutuyu taşıyan sahte çekim (kutular ekranın ortasında). */
function fakeShots() {
  const shots = {};
  for (const [name, { device, targets }] of neededShots()) {
    const view = device === 'mac' ? { width: 1440, height: 900 } : { width: 412, height: 915 };
    shots[name] = { device, view, screen: `ekran/${name}.png`, targets: Object.fromEntries([...targets].map((target) => [target, { x: view.width / 4, y: view.height / 4, width: view.width / 2, height: view.height / 2 }])) };
  }
  return shots;
}

describe('tanıtım videosunun senaryosu', () => {
  it('yaklaşık 30 saniye; sahnelerin içindeki zamanlar sahnenin süresinde kalır', () => {
    const { scenes, duration } = timeline();
    expect(duration).toBeGreaterThanOrEqual(28);
    expect(duration).toBeLessThanOrEqual(36);
    for (const scene of scenes) {
      for (const device of ['mac', 'phone']) {
        const states = scene[device] ?? [];
        if (!states.length) continue;
        expect(states[0].t, `${scene.id} ${device}`).toBe(0);
        for (let i = 1; i < states.length; i++) expect(states[i].t, `${scene.id} ${device}`).toBeGreaterThan(states[i - 1].t);
        expect(states.at(-1).t).toBeLessThan(scene.duration);
      }
      for (const item of [...(scene.taps ?? []), ...(scene.marks ?? [])]) {
        expect(item.t, scene.id).toBeLessThan(scene.duration);
        expect(scene[item.device]?.length, `${scene.id}: ${item.device} ekranı yok`).toBeGreaterThan(0);
      }
    }
  });

  it('her seslendirme satırı videonun içinde başlar ve Türkçe altyazısı vardır', () => {
    const { duration } = timeline();
    const lines = voiceLines();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.tr, line.text).toBeTruthy();
      expect(line.t).toBeLessThan(duration - 1);
    }
    expect(lines.map((line) => line.t)).toEqual([...lines.map((line) => line.t)].sort((a, b) => a - b));
  });

  it('dokunma ve vurgu o anda ekranda olan durumun kutusunu ister', () => {
    const wanted = neededShots();
    for (const scene of SCENES) {
      for (const { t, device, target } of [...(scene.taps ?? []), ...(scene.marks ?? [])]) {
        const current = [...scene[device]].reverse().find((state) => state.t <= t);
        expect(wanted.get(current.shot).targets.has(target), `${scene.id}: ${current.shot} › ${target}`).toBe(true);
      }
    }
    expect(() => neededShots([{ id: 'x', duration: 2, taps: [{ t: 1, device: 'mac', target: 'a' }] }])).toThrow(/ekranı yok/);
  });
});

describe('kare sayfasının planı', () => {
  it('dokunmalar ve vurgular ekranın oranıyla (0–1) gelir; kapak Mac ve telefonun kasasını kullanır', () => {
    const plan = buildPlan(fakeShots());
    expect(plan).toMatchObject({ width: VIDEO.width, height: VIDEO.height, duration: timeline().duration });
    const taps = plan.scenes.flatMap((scene) => scene.taps);
    const marks = plan.scenes.flatMap((scene) => scene.marks);
    expect(taps.length).toBeGreaterThan(0);
    expect(marks.length).toBeGreaterThan(0);
    for (const tap of taps) expect([tap.x, tap.y]).toEqual([0.5, 0.5]);
    for (const mark of marks) expect([mark.x, mark.y, mark.width, mark.height]).toEqual([0.25, 0.25, 0.5, 0.5]);
    expect(plan.cover.mac.src).toBe('/dosya/ekran/mac-kasa.png');
    expect(plan.cover.phone.src).toBe('/dosya/ekran/tel-kasa.png');
  });

  it('çekilmemiş ekran açıkça söylenir', () => {
    const shots = fakeShots();
    delete shots['mac-onay'];
    expect(() => buildPlan(shots)).toThrow(/mac-onay çekilmemiş/);
  });
});

describe('Shorts', () => {
  const tanitimShots = neededShots();
  for (const [name, short] of Object.entries(SHORTS)) {
    it(`${name}: dikey, 12–25 sn, ekran yazısı sesle aynı cümle, ekranlar tanıtım videosunun çekiminden`, () => {
      expect(short.format.height).toBeGreaterThan(short.format.width);
      const { duration } = timeline(short.scenes);
      expect(duration).toBeGreaterThanOrEqual(12);
      expect(duration).toBeLessThanOrEqual(25);
      for (const scene of short.scenes) {
        // Altyazıyı kapalı izleyen izleyici sesi ekrandan okur: başlık seslendirmenin aynı cümlesi
        const said = (scene.voice ?? []).map((line) => line.text).join(' ');
        expect(scene.caption.title.replaceAll('**', ''), scene.id).toBe(said);
        expect(scene.layout, `${scene.id}: Shorts'ta kapanış kartı yok`).not.toBe('kapanis');
      }
      // Çekim yalnız bildiği ekranları çeker: Shorts'un ekranı ve kutusu tanıtım videosununkilerden
      for (const [shot, { targets }] of neededShots(short.scenes)) {
        expect(tanitimShots.has(shot), `${name}: ${shot}`).toBe(true);
        for (const target of targets) expect(tanitimShots.get(shot).targets.has(target), `${name}: ${shot} › ${target}`).toBe(true);
      }
      expect(short.scenes.at(-1).brand?.url, 'marka son sahnede').toBeTruthy();
    });

    it(`${name}: plan dikey başlık ölçüsünü taşır, kapağı yok`, () => {
      const plan = buildPlan(fakeShots(), VIDEOS[name]);
      expect(plan).toMatchObject({ width: 1080, height: 1920, vertical: true, cover: null });
      expect(plan.captionStyle.maxText).toBeLessThan(1080);
      expect(plan.scenes.at(-1).brand).toBeTruthy();
    });
  }
});

describe('reklam videoları', () => {
  const tanitimShots = neededShots();
  for (const [name, ad] of Object.entries(ADS)) {
    it(`${name}: dikey, 12–25 sn, seslendirmesiz, her sahnede yazı, ekranlar tanıtım videosunun çekiminden`, () => {
      expect(ad.format.height).toBeGreaterThan(ad.format.width);
      const { duration } = timeline(ad.scenes);
      expect(duration).toBeGreaterThanOrEqual(12);
      expect(duration).toBeLessThanOrEqual(25);
      expect(voiceLines(ad.scenes), 'Türkçe yapay ses yok: yalnız müzik').toEqual([]);
      for (const scene of ad.scenes) {
        expect(scene.caption?.title, scene.id).toBeTruthy();
        expect(scene.layout, `${scene.id}: kapanış kartı yok`).not.toBe('kapanis');
      }
      for (const [shot, { targets }] of neededShots(ad.scenes)) {
        expect(tanitimShots.has(shot), `${name}: ${shot}`).toBe(true);
        for (const target of targets) expect(tanitimShots.get(shot).targets.has(target), `${name}: ${shot} › ${target}`).toBe(true);
      }
      expect(ad.scenes.at(-1).brand?.url, 'marka son sahnede').toBeTruthy();
    });
  }
});

describe('çekimin saat dilimi', () => {
  it('her UTC saatinde yerel saat 9', () => {
    for (let hour = 0; hour < 24; hour++) {
      const now = new Date(Date.UTC(2026, 11, 19, hour, 30));
      const local = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: morningZone(now) }).format(now);
      expect(local, `UTC ${hour}`).toBe('09');
    }
  });
});
