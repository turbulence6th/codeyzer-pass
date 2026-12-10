// @vitest-environment node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sleep } from '../tarayici/chromium';
import { androidDevice } from './android';
import { createVault, type DesktopApp, revealedRecords } from './masaustu';
import { OUTPUT, saveShot } from './ortam';

/**
 * İki sürüm, Android emülatöründe tek cihaz (TEST_STRATEJISI.md 9.5, 9.6; KARMA_MUHUR.md 3.14 › Kategori 5'e geçiş): emülatör
 * aynı ağdaki cihazları görmediği için eşitlemeye girmez, yalnız yükseltme denenir. scripts/uctan-uca/calistir.mjs
 * (--iki-surum ve android) emülatörü temiz açar, eski sürümün APK'sını kurar ve bu dosyayı UCTAN_UCA_ANDROID_ASAMA=eski ile
 * koşturur: kasa arayüzden kurulur, iki kayıt eklenir, eski sürümün KEM deposu görülür (algoritma çevikliğinden önce, v4.0.3'te
 * mlkem-anahtari; sonra kem-anahtarlari). Sonra yeni APK silinmeden üstüne kurulur (adb install -r) ve dosya
 * UCTAN_UCA_ANDROID_ASAMA=yeni ile koşar: kasa açılır, kayıtlar ve cihaz kimliği durur, yeni sürümün düzenlediği kayıt
 * kilitlenip açılınca okunur (geçmişi ayrı şifreli, inceleme bulgusu S7), KEM deposu kem-anahtarlari (mlkem-anahtari yok),
 * duyuru ML-KEM-1024 ve ML-DSA-87'yi taşır.
 * Kuantum kısmı WebView'ın ML-KEM ve ML-DSA desteğini ister (koşucu Chromium'un WebView'ını kurar): eski aşamada cihaz
 * "sistemi güncelle" (update-system) dediyse WebView desteklemiyor demektir; o zaman kuantum kısmı sınanmaz, yalnız cihazın
 * anahtar üretmediği ve aynı notu gösterdiği denetlenir. Aşamalar arası bilgi (deneme verisi) çıktı klasöründe.
 */
const SERIAL = process.env.UCTAN_UCA_ANDROID;
const STAGE = process.env.UCTAN_UCA_ANDROID_ASAMA as 'eski' | 'yeni' | undefined;
const STATE = path.join(OUTPUT, 'android-iki-surum.json');
const RECORDS: Record<string, string> = { 'eski-1@ornek.com': 'eski-parola-1', 'eski-2@ornek.com': 'eski-parola-2' };

/**
 * Eski aşamanın gördüğü (yeni aşamada okunur). update-system: WebView ML-KEM ve ML-DSA'yı desteklemiyor. kemYeni: eski sürüm
 * algoritma çevikliğini biliyor (v4.0.5 ve sonrası).
 */
const BEFORE = STAGE === 'yeni' && existsSync(STATE) ? (JSON.parse(readFileSync(STATE, 'utf8')) as { self: string; ops: number; quantum: string; kemYeni?: boolean }) : undefined;
const QUANTUM = BEFORE?.quantum !== 'update-system';

let device: ReturnType<typeof androidDevice>;
let app: DesktopApp;

const rowsOf = async () =>
  Object.fromEntries((await revealedRecords<[string, string]>(app, `(_id, p) => [p.data.kullaniciAdi ?? '', p.data.parola ?? '']`)).map(([user, password]) => [user, password]));

const viewOf = () =>
  app.vault<{ self: string; ops: number; quantum: string; kemYeni: boolean; kemEski: boolean; duyuru: null | { algKeys: string[]; priorOps: Array<{ alg: string; n: number }> } }>(`(async () => {
    const s = app.getState();
    const registry = app.session.engine.registry;
    const has = async (name) => (await app.platform.storage.getItem(app.key(name))) !== null;
    const announced = registry.announcedSelf();
    return {
      self: s.self.deviceId,
      ops: registry.getOps().length,
      quantum: (s.devices.find((d) => d.isSelf) || {}).quantum,
      kemYeni: await has('kem-anahtarlari'),
      kemEski: await has('mlkem-anahtari'),
      duyuru: announced ? { algKeys: (announced.algKeys || []).map((k) => k.alg), priorOps: (announced.priorOps || []).map((p) => ({ alg: p.alg, n: p.ops.length })) } : null,
    };
  })()`);

describe.skipIf(!SERIAL || !STAGE)(`Android emülatörü, iki sürüm: ${STAGE ?? ''}`, () => {
  beforeAll(async () => {
    device = androidDevice(SERIAL!, process.env.ADB ?? 'adb');
    device.openApp();
    app = await device.webView('and');
  });

  afterAll(async () => {
    saveShot(`and-iki-surum-${STAGE}`, device.screen());
    await app?.stop();
  });

  it.runIf(STAGE === 'eski')('eski sürüm: kasa kurulur, kayıtlar eklenir', async () => {
    await createVault(app, 'Emülatör');
    for (const [user, password] of Object.entries(RECORDS)) {
      await app.vault(`app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(user)}, parola: ${JSON.stringify(password)} }, metadata: { serviceName: 'İki sürüm', url: 'https://iki-surum.ornek.com' } })`);
    }
    expect(await rowsOf()).toEqual(RECORDS);
    // WebView ML-KEM'i destekliyorsa (eski sürüm durumu çalışma ortamından hesaplar) anahtar kurulumdan sonra üretilir: beklenir.
    // Depo sürüme göre: çeviklikten önce (v4.0.3) mlkem-anahtari, sonra (v4.0.5) kem-anahtarlari
    let view = await viewOf();
    for (let attempt = 0; attempt < 30 && view.quantum !== 'update-system' && !view.kemEski && !view.kemYeni; attempt++) {
      await sleep(1000);
      view = await viewOf();
    }
    console.log(`[and eski] ${JSON.stringify({ ...view, self: undefined })}`);
    writeFileSync(STATE, JSON.stringify(view));
    if (view.quantum !== 'update-system') expect.soft(view.kemEski || view.kemYeni, 'eski sürümün KEM deposu').toBe(true);
    // Depolar diske yazılsın: kilitlenir (uygulama kapanmadan üstüne kurulacak)
    await app.vault('app.lock()');
    await sleep(1000);
  }, 180_000);

  it.runIf(STAGE === 'yeni')('yeni sürüm üstüne kurulunca: kasa açılır, kayıtlar ve cihaz kimliği durur', async () => {
    const phase = await app.waitFor<string>(`(() => { const p = __uu.app().getState().phase; return p === 'loading' ? '' : p; })()`, 'açılış', 60_000);
    expect(phase, 'yükseltmeden sonra kasa').toBe('locked');
    await app.vault('app.unlock()');
    await app.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kilidin açılması', 60_000);
    expect(await rowsOf()).toEqual(RECORDS);
    const current = await viewOf();
    expect.soft(current.self, 'cihaz kimliği').toBe(BEFORE?.self);
    expect.soft(current.ops, 'cihaz listesi işlemleri').toBeGreaterThanOrEqual(BEFORE?.ops ?? 0);
    // Yeni sürümün yazdığı hal (geçmişi ayrı şifreli; inceleme bulgusu S7) kilitlenip açılınca okunur
    const [[editId] = []] = (await revealedRecords<[string, string]>(app, `(id, p) => [id, p.data.kullaniciAdi ?? '']`)).filter(([, user]) => user === 'eski-1@ornek.com');
    await app.vault(`app.saveRecord({ data: { parola: 'yeni-parola-1' } }, ${JSON.stringify(editId)})`);
    await app.vault('app.lock()');
    await app.waitFor(`__uu.app().getState().phase === 'locked'`, 'kilitlenme', 30_000);
    await app.vault('app.unlock()');
    await app.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kilidin yeniden açılması', 60_000);
    expect(await rowsOf()).toEqual({ ...RECORDS, 'eski-1@ornek.com': 'yeni-parola-1' });
  }, 180_000);

  it.runIf(STAGE === 'yeni' && QUANTUM)('kuantum: KEM deposu geçer, yeni anahtarlar duyurulur, cihaz kendini hazır görür', async () => {
    // KEM anahtarı ve duyuru kilit açılışında: biraz beklenir
    let current = await viewOf();
    for (let attempt = 0; attempt < 30 && !(current.kemYeni && current.duyuru?.algKeys.length); attempt++) {
      await sleep(1000);
      current = await viewOf();
    }
    console.log(`[and yeni] ${JSON.stringify({ ...current, self: undefined })}`);
    expect.soft(current.kemYeni, 'kem-anahtarlari').toBe(true);
    expect.soft(current.kemEski, 'mlkem-anahtari silinmiş').toBe(false);
    expect.soft(current.duyuru?.algKeys, "duyurunun algKeys'i").toEqual(['ML-DSA-87', 'ML-KEM-1024']);
    // Çeviklikli sürümde kurulan kasada her işlem baştan ML-DSA-87 imzalı: imzasız önceki işlem yok
    if (BEFORE?.kemYeni) expect.soft(current.duyuru?.priorOps, "priorOps'u (imzasız önceki işlem yok)").toEqual([]);
    else expect.soft(current.duyuru?.priorOps.find((entry) => entry.alg === 'ML-DSA-87')?.n ?? 0, "priorOps'u (ML-DSA-87)").toBeGreaterThan(0);
    expect.soft(current.quantum, 'bu cihaz').toBe('ready');
    await app.run(`(location.hash = '#/cihazlar', true)`);
    await sleep(1500);
    saveShot('and-iki-surum-yeni-cihazlar', await app.screenshot());
  }, 180_000);

  it.runIf(STAGE === 'yeni' && !QUANTUM)("kuantum sınanmadı (WebView ML-KEM ve ML-DSA'yı desteklemiyor): cihaz anahtar üretmez, sistemi güncelle der", async () => {
    await sleep(5000);
    const current = await viewOf();
    console.log(`[and yeni] ${JSON.stringify({ ...current, self: undefined })}`);
    expect.soft(current.quantum, 'bu cihaz').toBe('update-system');
    expect.soft(current.kemYeni, 'kem-anahtarlari').toBe(false);
    expect.soft(current.duyuru?.algKeys ?? [], "duyurunun algKeys'i").toEqual([]);
  }, 60_000);
});
