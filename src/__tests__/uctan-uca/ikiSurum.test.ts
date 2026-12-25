// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sleep } from '../tarayici/chromium';
import { startIphone } from './iphone';
import { attachDesktop, createVault, type DesktopApp, type Peer, revealedRecords, startDesktop } from './masaustu';
import { saveShot, waitFor } from './ortam';

/**
 * İki sürüm yan yana, gerçek uygulamalarla (TEST_STRATEJISI.md 9.5'in üçüncü katmanı, 9.6; KARMA_MUHUR.md 3.14 › Kategori 5'e
 * geçiş, Algoritma çevikliği). scripts/uctan-uca/calistir.mjs --iki-surum[=<ref>] aşamaları sırayla koşturur, her aşamada bu
 * dosya bir kez koşar. Aşama "kur": bütün cihazlar eski sürümde; Mac kasayı kurar, diğerleri katılır, her cihaz bir kayıt
 * ekler. Sonraki her aşamada bir cihaz yeni sürüme geçer (önce Mac, sonra uzak masaüstleri, sonra iPhone simülatörü):
 * profil silinmez, simülatörde uygulama silinmeden üstüne kurulur. Her aşamada her cihaz kilidini açar, yeni bir kayıt ekler.
 * Beklenti eski sürüme göre (kurda Mac'in KEM deposundan anlaşılır, durumda eskiCeviklikli): algoritma çevikliğinden önceki
 * sürümle (v4.0.3) yalnız aynı sürümdeki cihazların kayıtları birbirine ulaşır, sürümler arası eşitleme (eski sürüm yeni
 * duyuruyu ve mektupları reddeder, yeni sürüm eski alanları okumaz) beklenmez, gözlenip yazılır; çeviklikli sürümle (v4.0.5
 * ve sonrası) karışık dönemde de her kayıt her cihaza ulaşır.
 *
 * Her aşamada denetlenen: hiçbir kayıt, cihaz listesi işlemi ve cihaz kaybolmaz; anahtar çelişkisi yok; yeni sürümdeki
 * cihazın KEM deposu (kem-anahtarlari) var, eskisi (mlkem-anahtari) silinmiş, duyurusu ML-KEM-1024 ve ML-DSA-87'yi ve ML-DSA-87
 * imzasız önceki işlemlerini (priorOps) taşır. Gösterge: çeviklikten önceki sürümden geçişte yeni sürümdeki cihaz kendini ve
 * yeni eşlerini 'ready', eski eşlerini 'update-device' görür ve 'Güncelleme gerekiyor' der; çeviklikli sürümden geçişte
 * (yeni algoritma yokken) herkes 'ready', not yok. Son aşamada her kayıt her cihazda, bütün cihazlar 'ready', Cihazlar
 * ekranında not yok. Cihazlar ekranının görüntüsü her aşamada her cihazdan alınır.
 *
 * Aynı anda düzenleme (inceleme bulgusu S7, SUNUCUSUZ_SENKRON_MIMARISI.md 5.1): her aşamada yeni bir kayıt bütün cihazlara
 * ulaşır, eşitleme her cihazda kapanır (autoSync), düzenleyenler aynı kaydı birbirini görmeden değiştirir, eşitleme açılınca
 * hepsi aynı hale gelir. Karışık dönemde Mac (yeni) ve bir eski cihaz düzenler: eski sürümün hali geçmiş taşımaz, hiçbir
 * cihaz çakışma bildirmez (sürümler arası eşitleme beklenmiyorsa atlanır). Son aşamada bütün cihazlar düzenler: kazanmayan
 * her düzenleyen bir kez bildirir, saklanan hal kendi düzenlemesi, kazanan ve başkası bildirmez; biri arayüzden "Bu
 * cihazdakini geri yükle"yi, ötekiler "Kasadakini koru"yu seçer, geri yüklenen hal her cihaza ulaşır, yeni çakışma doğmaz.
 * Aşamalar arası bilgi (kayıtlar, işlem kimlikleri, cihaz kimlikleri) durum dosyasında: yalnız deneme verisi.
 *
 * Ortam: UCTAN_UCA_IKI_SURUM = { asama, sira, son, surumler: { mac, win?, lnx?, iph? }, eskiMasaustu, durum };
 * UCTAN_UCA_UZAK ve UCTAN_UCA_IPHONE esitleme.test.ts'teki gibi (iPhone'un o aşamadaki derlemesi).
 */
type Version = 'eski' | 'yeni';
const PLAN = JSON.parse(process.env.UCTAN_UCA_IKI_SURUM ?? 'null') as null | {
  asama: string;
  sira: number;
  son: boolean;
  surumler: Record<string, Version>;
  eskiMasaustu: string;
  durum: string;
};
const REMOTES = JSON.parse(process.env.UCTAN_UCA_UZAK ?? '[]') as Array<{ ad: string; devtools: string }>;
const IPHONE_APP = process.env.UCTAN_UCA_IPHONE;
const SYNC_TIMEOUT = 150_000;
const FIRST = PLAN?.asama === 'kur';
/** Mac'in profili: olağan eşitleme testininkinden (uctan-uca-mac) ayrı. */
const MAC_PROFILE = 'uctan-uca-2s-mac';
/** Notların metinleri (quantumNotice.ts; eski sürümünkiler de): son aşamada hiçbiri görünmemeli. */
const NOTES = [
  'Güncelleme gerekiyor',
  'Bu cihaz güncel değil',
  'Bu cihazdaki Codeyzer Pass eski',
  'Bu cihaz için başka bir anahtar bildirildi',
  'Bu cihazla eşitleme kuantuma karşı korunmuyor',
  'Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor',
];

/** Aşamalar arası bilgi (deneme verisi): cihaz başına kimlik, kayıtlar (kullanıcı adı → parola), işlem kimlikleri. */
interface State {
  cihazlar: Record<string, { id: string; kayitlar: Record<string, string>; islemler: string[] }>;
  /** Şimdiye kadar eklenen bütün kayıtlar (kullanıcı adı → parola): son aşamada hepsi her cihazda. */
  olusturulan: Record<string, string>;
  /** Aşamaların gözlemleri (rapora). */
  gozlemler: string[];
  /**
   * Eski sürüm algoritma çevikliğini biliyor (kurda Mac'in KEM deposu kem-anahtarlari): karışık dönemde de eşitleme iki yönde
   * sürer. Çeviklikten önceki sürümde (v4.0.3) depo mlkem-anahtari'ydı, sürümler arası eşitleme beklenmez.
   */
  eskiCeviklikli?: boolean;
}

const state: State = PLAN && !FIRST && existsSync(PLAN.durum) ? (JSON.parse(readFileSync(PLAN.durum, 'utf8')) as State) : { cihazlar: {}, olusturulan: {}, gozlemler: [] };
const saveState = () => {
  if (!PLAN) return;
  mkdirSync(path.dirname(PLAN.durum), { recursive: true });
  writeFileSync(PLAN.durum, JSON.stringify(state, null, 2));
};
const note = (line: string) => {
  const text = `[${PLAN?.sira}-${PLAN?.asama}] ${line}`;
  state.gozlemler.push(text);
  console.log(text);
};

/**
 * Gözlem çağrısı, cevapsız kalırsa yeniden: karışık dönemde eski iPhone'un Web Denetçisi bir çağrıya 30 sn cevap vermedi
 * (7 Aralık 2026; uygulama ekranda açıktı). Her deneme günlüğe yazılır.
 */
async function patiently<T>(app: Peer, what: string, call: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    try {
      return await call();
    } catch (error) {
      note(`${app.name}: ${what} ${attempt}. denemede cevapsız (${Math.round((Date.now() - started) / 1000)} sn): ${(error as Error).message.split('\n')[0]}`);
      if (attempt >= 4) throw error;
      await sleep(5000);
    }
  }
}

const devices: Peer[] = [];
let mac: DesktopApp | undefined;
const versionOf = (app: Peer): Version => PLAN!.surumler[app.name]!;

/** Silinmemiş kayıtlar: kullanıcı adı → parola (durumdaki liste özet; içerik revealRecords'la çözülür). */
const rowsOf = async (app: Peer) =>
  Object.fromEntries((await revealedRecords<[string, string]>(app, `(_id, p) => [p.data.kullaniciAdi ?? '', p.data.parola ?? '']`)).map(([user, password]) => [user, password]));

/** Kaydın kimliği, kullanıcı adından. */
const idOf = async (app: Peer, user: string) =>
  (await revealedRecords<[string, string]>(app, `(id, p) => [p.data.kullaniciAdi ?? '', id]`)).find(([name]) => name === user)?.[1];

/** Cihazın bu kayıttaki çakışmalarının anahtarları (S7); eski sürümün durumunda çakışma yok: boş. */
const conflictsOf = (app: Peer, id: string) =>
  app.vault<string[]>(`(app.getState().conflicts ?? []).filter((c) => c.id === ${JSON.stringify(id)}).map((c) => c.key)`);

/** Cihazın görünümü (iki sürümde de var olan yöntemlerle): cihazlar, işlemler, çelişkiler, KEM depoları, kendi duyurusu. */
interface View {
  self: string;
  cihazlar: Array<{ id: string; ad: string; kendisi: boolean; quantum: string; celiski: string[] | null; algKeys: string[]; eskiAlanlar: string[] }>;
  guvenilen: string[];
  islemler: string[];
  celiskiler: number;
  kemYeni: boolean;
  kemEski: boolean;
  duyuru: null | { algKeys: string[]; priorOps: Array<{ alg: string; n: number }>; eskiAlanlar: string[] };
}
const viewOf = (app: Peer) =>
  app.vault<View>(`(async () => {
    const s = app.getState();
    const registry = app.session.engine.registry;
    const has = async (name) => (await app.platform.storage.getItem(app.key(name))) !== null;
    const old = (info) => ['kemPublicKey', 'dsaPublicKey', 'dsaPriorOps'].filter((field) => info && info[field] !== undefined);
    const announced = registry.announcedSelf();
    return {
      self: s.self.deviceId,
      cihazlar: s.devices.map((d) => ({ id: d.info.deviceId, ad: d.info.name, kendisi: d.isSelf, quantum: d.quantum, celiski: d.keyConflict ? d.keyConflict.reportedBy : null, algKeys: (d.info.algKeys || []).map((k) => k.alg), eskiAlanlar: old(d.info) })),
      guvenilen: registry.trustedDevices().map((d) => d.deviceId),
      islemler: registry.getOps().map((op) => op.opId),
      celiskiler: registry.keyConflicts().length,
      kemYeni: await has('kem-anahtarlari'),
      kemEski: await has('mlkem-anahtari'),
      duyuru: announced ? { algKeys: (announced.algKeys || []).map((k) => k.alg), priorOps: (announced.priorOps || []).map((p) => ({ alg: p.alg, n: p.ops.length })), eskiAlanlar: old(announced) } : null,
    };
  })()`);

/** Açılış: kurulum aşamasında (ilk aşamada katılacak cihaz) bekler; kilitliyse açar. Kasa kaybolmuşsa (setup, failed) hata. */
async function openVault(app: Peer, expectSetup: boolean): Promise<void> {
  const phase = await app.waitFor<string>(`(() => { const p = __uu.app().getState().phase; return p === 'loading' ? '' : p; })()`, 'açılış', 90_000);
  if (expectSetup) {
    if (phase !== 'setup') throw new Error(`${app.name}: kurulum ekranı beklenirken ${phase}`);
    return;
  }
  if (phase === 'locked') {
    await app.vault('app.unlock()');
    await app.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kilidin açılması', 60_000);
    return;
  }
  if (phase !== 'unlocked') {
    const error = await app.vault<string>(`String(app.getState().error ?? '')`).catch(() => '');
    throw new Error(`${app.name}: kasa açılmadı (aşama ${phase}${error ? `: ${error}` : ''})`);
  }
}

/** Mac'in daveti, katılan cihazda joinWithCode (QR'ın değeri kamera yerine); kod iki tarafta aynı, Mac onaylar. */
async function join(host: DesktopApp, peer: Peer): Promise<void> {
  await host.vault('app.startInvite()');
  const qr = await host.waitFor<string>(`__uu.app().getState().pairing?.qr`, 'davet');
  const joined = peer.vault<string>(`app.joinWithCode(${JSON.stringify(peer.name)}, ${JSON.stringify(qr)}).then(() => 'katildi', (e) => 'hata: ' + e.message)`);
  const code = await Promise.race([
    host.waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.stage === 'confirm' ? p.code : ''; })()`, `${peer.name} için onay`, 60_000),
    joined.then((result) => Promise.reject(new Error(`${peer.name}: katılma onaydan önce bitti: ${result}`))),
  ]);
  expect(await peer.waitFor<string>(`__uu.app().getState().pairing?.code ?? ''`, 'güvenlik kodu')).toBe(code);
  await host.vault('app.confirmPairing(true)');
  expect(await joined).toBe('katildi');
  await peer.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kasaya katılım', 60_000);
  await host.vault('app.closePairing()');
}

const shotDevices = async (label: string) => {
  for (const app of devices) {
    await app.run(`(location.hash = '#/cihazlar', true)`).catch(() => undefined);
    await sleep(1500);
    saveShot(`${PLAN!.sira}-${PLAN!.asama}-${app.name}-${versionOf(app)}-${label}`, await app.screenshot().catch(() => Buffer.alloc(0)));
  }
};

describe.skipIf(!PLAN)(`İki sürüm: aşama ${PLAN?.sira} (${PLAN?.asama}; ${Object.entries(PLAN?.surumler ?? {}).map(([name, version]) => `${name} ${version}`).join(', ')})`, () => {
  beforeAll(async () => {
    mac = await startDesktop('mac', { desktop: PLAN!.surumler.mac === 'eski' ? PLAN!.eskiMasaustu : undefined, profile: MAC_PROFILE, keep: true });
    devices.push(mac);
    for (const remote of REMOTES) devices.push(await attachDesktop(remote.devtools, remote.ad));
    if (IPHONE_APP) devices.push(await startIphone(IPHONE_APP, 'iph', { keep: !FIRST }));
  });

  afterEach(async (context) => {
    if (context.task.result?.state !== 'fail') return;
    for (const app of devices) saveShot(`${PLAN!.sira}-${PLAN!.asama}-hata-${app.name}`, await app.screenshot().catch(() => Buffer.alloc(0)));
  });

  afterAll(async () => {
    saveState();
    for (const app of devices.slice(1)) await app.stop();
    await mac?.stop();
  });

  it.runIf(FIRST)('eski sürümle kasa kurulur, cihazlar katılır, kayıtlar her cihaza ulaşır', async () => {
    await openVault(mac!, true);
    await createVault(mac!, 'Mac');
    for (const peer of devices.slice(1)) {
      await openVault(peer, true);
      await join(mac!, peer);
    }
    for (const app of devices) {
      const user = `kur-${app.name}@ornek.com`;
      state.olusturulan[user] = `Kur-${app.name}-1`;
      await app.vault(`app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(user)}, parola: ${JSON.stringify(state.olusturulan[user])} }, metadata: { serviceName: ${JSON.stringify(`Kur ${app.name}`)}, url: 'https://kur.ornek.com' } })`);
    }
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    for (const app of devices) {
      await waitFor(async () => {
        const rows = await rowsOf(app);
        return Object.entries(state.olusturulan).every(([user, password]) => rows[user] === password);
      }, `${app.name}: kurulumun kayıtları`, SYNC_TIMEOUT);
    }
    for (const app of devices) {
      const view = await viewOf(app);
      state.cihazlar[app.name] = { id: view.self, kayitlar: await rowsOf(app), islemler: view.islemler };
      expect(view.guvenilen.length, `${app.name}: listedeki cihazlar`).toBe(devices.length);
      expect(view.celiskiler, `${app.name}: anahtar çelişkisi`).toBe(0);
      if (app === mac) state.eskiCeviklikli = view.kemYeni;
      note(
        `${app.name} (eski): ${view.islemler.length} işlem; KEM deposu eski=${view.kemEski} yeni=${view.kemYeni}; duyuru ${JSON.stringify(view.duyuru)}; quantum ${view.cihazlar.map((d) => `${d.ad}=${d.quantum}`).join(' ')}`,
      );
    }
    note(`eski sürüm ${state.eskiCeviklikli ? 'çeviklikli: karışık dönemde eşitleme iki yönde beklenir' : 'çeviklikten önce: sürümler arası eşitleme beklenmez'}`);
    saveState();
    await shotDevices('cihazlar');
  }, 600_000);

  it.runIf(!FIRST)('yükseltme: kasalar açılır, hiçbir şey kaybolmaz, aynı sürümdekiler eşitlenir, gösterge sürümleri doğru gösterir', async () => {
    const ids = Object.fromEntries(Object.entries(state.cihazlar).map(([name, device]) => [name, device.id]));
    const nameOf = (id: string) => Object.entries(ids).find(([, value]) => value === id)?.[0] ?? id.slice(0, 8);
    // Açılış: kilit, ilk açılışta yükselen cihazın KEM anahtarı ve duyurusu
    for (const app of devices) await openVault(app, false);
    const before: Record<string, Record<string, string>> = {};
    for (const app of devices) before[app.name] = await patiently(app, 'kayıtlar', () => rowsOf(app));
    // Her cihaz bir kayıt ekler
    const added: Record<string, [string, string]> = {};
    for (const app of devices) {
      const user = `${PLAN!.asama}-${app.name}@ornek.com`;
      const password = `${PLAN!.asama}-${app.name}-${PLAN!.sira}`;
      added[app.name] = [user, password];
      state.olusturulan[user] = password;
      await app.vault(`app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(user)}, parola: ${JSON.stringify(password)} }, metadata: { serviceName: ${JSON.stringify(`${PLAN!.asama} ${app.name}`)}, url: 'https://iki-surum.ornek.com' } })`);
    }
    saveState();
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    // Eşitlenen cihazlar (çeviklikli eski sürümle hepsi, öncekiyle aynı sürümdekiler): her birinin önceki kayıtları ve yeni
    // kaydı hepsine ulaşmalı
    const expected = (app: Peer) => {
      const rows: Record<string, string> = {};
      for (const other of devices.filter((candidate) => state.eskiCeviklikli || versionOf(candidate) === versionOf(app))) {
        Object.assign(rows, before[other.name]);
        rows[added[other.name]![0]] = added[other.name]![1];
      }
      return rows;
    };
    const missing: Record<string, string[]> = {};
    for (const app of devices) {
      const want = expected(app);
      await waitFor(async () => {
        const rows = await rowsOf(app);
        missing[app.name] = Object.keys(want).filter((user) => rows[user] !== want[user]);
        return missing[app.name]!.length === 0;
      }, `${app.name}: ${state.eskiCeviklikli ? 'bütün cihazların' : 'aynı sürümdeki cihazların'} kayıtları`, SYNC_TIMEOUT).catch((error: Error) => {
        expect.soft(missing[app.name], `${app.name} (${versionOf(app)}): eksik kayıtlar — ${error.message}`).toEqual([]);
      });
    }
    // Sürümler arası mektuplar da gitsin, reddedilsin (gözlem için): bir tur daha
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    await sleep(20_000);

    for (const app of devices) {
      const version = versionOf(app);
      const view = await patiently(app, 'görünüm', () => viewOf(app));
      const rows = await patiently(app, 'kayıtlar', () => rowsOf(app));
      const previous = state.cihazlar[app.name]!;
      // Hiçbir şey kaybolmaz
      expect.soft(view.self, `${app.name}: cihaz kimliği`).toBe(previous.id);
      expect.soft(Object.keys(previous.kayitlar).filter((user) => rows[user] !== previous.kayitlar[user]), `${app.name} (${version}): önceki kayıtlardan kaybolan`).toEqual([]);
      expect.soft(previous.islemler.filter((op) => !view.islemler.includes(op)), `${app.name} (${version}): kaybolan liste işlemleri`).toEqual([]);
      expect.soft(Object.values(ids).filter((id) => !view.guvenilen.includes(id)).map(nameOf), `${app.name} (${version}): listeden düşen cihazlar`).toEqual([]);
      expect.soft(view.celiskiler, `${app.name} (${version}): anahtar çelişkisi (registry)`).toBe(0);
      expect.soft(view.cihazlar.filter((d) => d.celiski).map((d) => d.ad), `${app.name} (${version}): anahtar çelişkisi (Cihazlar)`).toEqual([]);
      const quantum = Object.fromEntries(view.cihazlar.map((d) => [nameOf(d.id), d.quantum]));
      if (state.eskiCeviklikli) {
        // Çeviklikli sürümle (yeni algoritma yokken) iki sürüm aynı anahtarları duyurur: herkes ready
        expect.soft(quantum, `${app.name} (${version}): quantum`).toEqual(Object.fromEntries(devices.map((other) => [other.name, 'ready'])));
      }
      if (version === 'yeni') {
        // Gösterge (çeviklikten önceki sürümden geçişte): kendisi ve yeni eşleri ready, eski eşleri update-device ('Güncelleme gerekiyor')
        const want = Object.fromEntries(devices.map((other) => [other.name, other === app || versionOf(other) === 'yeni' || state.eskiCeviklikli ? 'ready' : 'update-device']));
        expect.soft(quantum, `${app.name}: quantum`).toEqual(want);
        // KEM deposu geçti, duyuru yeni anahtarları ve ML-DSA-87 imzasız önceki işlemlerini taşır
        expect.soft(view.kemYeni, `${app.name}: kem-anahtarlari`).toBe(true);
        expect.soft(view.kemEski, `${app.name}: mlkem-anahtari silinmiş`).toBe(false);
        expect.soft(view.duyuru?.algKeys, `${app.name}: duyurunun algKeys'i`).toEqual(['ML-DSA-87', 'ML-KEM-1024']);
        // Çeviklikli sürümde kurulan kasada her işlem baştan ML-DSA-87 imzalı: imzasız önceki işlem yok
        if (state.eskiCeviklikli) expect.soft(view.duyuru?.priorOps, `${app.name}: duyurunun priorOps'u (imzasız önceki işlem yok)`).toEqual([]);
        else expect.soft(view.duyuru?.priorOps.find((entry) => entry.alg === 'ML-DSA-87')?.n ?? 0, `${app.name}: duyurunun priorOps'u (ML-DSA-87)`).toBeGreaterThan(0);
      }
      // Sürümler arası: başka sürümdeki cihazların bu aşamada eklediği kayıtlar (çeviklikten önceki sürümle gelmesi beklenmez)
      const crossed = devices.filter((other) => versionOf(other) !== version && rows[added[other.name]![0]] === added[other.name]![1]).map((other) => other.name);
      note(
        `${app.name} (${version}): ${Object.keys(rows).length} kayıt; ${view.islemler.length} işlem (önce ${previous.islemler.length}); KEM deposu eski=${view.kemEski} yeni=${view.kemYeni}; duyuru ${JSON.stringify(view.duyuru)}; quantum ${Object.entries(quantum).map(([name, value]) => `${name}=${value}`).join(' ')}; eşlerin eski alanları ${view.cihazlar.filter((d) => d.eskiAlanlar.length > 0).map((d) => `${d.ad}:${d.eskiAlanlar.join('+')}`).join(' ') || 'yok'}; başka sürümden gelen yeni kayıt: ${crossed.join(', ') || 'yok'}`,
      );
      state.cihazlar[app.name] = { id: view.self, kayitlar: rows, islemler: view.islemler };
    }
    saveState();

    // Cihazlar ekranı: görüntü ve notlar
    await shotDevices('cihazlar');
    for (const app of devices) {
      const text = await app.run<string>('document.body.innerText').catch(() => '');
      const shown = NOTES.filter((line) => text.includes(line));
      note(`${app.name} (${versionOf(app)}) Cihazlar ekranındaki notlar: ${shown.join(' | ') || 'yok'}`);
      if (state.eskiCeviklikli) expect.soft(shown, `${app.name} (${versionOf(app)}): not (çeviklikli sürümle karışık dönemde de yok)`).toEqual([]);
      else if (versionOf(app) === 'yeni' && devices.some((other) => versionOf(other) === 'eski')) {
        expect.soft(shown, `${app.name}: eski eşler için not`).toContain('Güncelleme gerekiyor');
      }
      if (PLAN!.son) expect.soft(shown, `${app.name}: son aşamada not`).toEqual([]);
    }

    if (PLAN!.son) {
      // Hepsi yükseldi: karışık dönemde eklenenler dahil her kayıt her cihazda
      for (const app of devices) {
        const rows = state.cihazlar[app.name]!.kayitlar;
        expect.soft(
          Object.keys(state.olusturulan).filter((user) => rows[user] !== state.olusturulan[user]),
          `${app.name}: son aşamada eksik kayıtlar`,
        ).toEqual([]);
      }
    }
  }, 900_000);

  it.runIf(!FIRST)('aynı anda düzenleme (S7): hepsi aynı hale gelir; yeni sürümde kazanmayan düzenleyen bir kez bildirir, geri yükleme her cihaza ulaşır', async () => {
    const allNew = devices.every((app) => versionOf(app) === 'yeni');
    const old = devices.find((app) => versionOf(app) === 'eski');
    if (!allNew && !state.eskiCeviklikli) {
      note('aynı anda düzenleme: karışık dönemde sürümler arası eşitleme beklenmediği için atlandı');
      return;
    }
    // Son aşamada herkes düzenler (sondan başa, Mac en son). Karışık dönemde Mac ve bir eski cihaz: aşamaya göre sırayla, önce
    // düzenleyen çoğunlukla kaybeder; iki yön de görülsün (geçmişli hal eski sürüme, geçmişsiz hal yeni sürüme kazanır)
    const editors = allNew ? [...devices].reverse() : PLAN!.sira % 2 === 1 ? [old!, mac!] : [mac!, old!];
    const user = `cakisma-${PLAN!.asama}@ornek.com`;
    const original = `Cakisma-${PLAN!.asama}-0`;
    const valueOf = async (app: Peer) => (await patiently(app, 'kayıtlar', () => rowsOf(app)))[user];
    await mac!.vault(
      `app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(user)}, parola: ${JSON.stringify(original)} }, metadata: { serviceName: ${JSON.stringify(`Çakışma ${PLAN!.asama}`)}, url: 'https://cakisma.ornek.com' } })`,
    );
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    for (const app of devices) await waitFor(async () => (await rowsOf(app))[user] === original, `${app.name}: çakışma kaydı`, SYNC_TIMEOUT);
    const id = (await idOf(mac!, user))!;
    const edits: Record<string, string> = {};
    try {
      // Eşitleme her cihazda kapanır (aktaran kalmasın); yoldaki tur biter
      for (const app of devices) await app.vault('app.updateSettings({ autoSync: false })');
      await sleep(5000);
      for (const app of editors) {
        edits[app.name] = `Cakisma-${PLAN!.asama}-${app.name}`;
        await app.vault(`app.saveRecord({ data: { parola: ${JSON.stringify(edits[app.name])} } }, ${JSON.stringify(id)})`);
        await sleep(2000);
      }
      await sleep(5000);
      // Birbirini görmeden: düzenleyende kendi hali, ötekilerde ilk hal
      for (const app of devices) expect(await valueOf(app), `${app.name}: eşitleme kapalıyken`).toBe(edits[app.name] ?? original);
    } finally {
      for (const app of devices) await app.vault('app.updateSettings({ autoSync: true })').catch(() => undefined);
    }
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    // Hepsi aynı hale gelir: damgası en yeni düzenleme
    const winnerValue = await waitFor(async () => {
      const values = await Promise.all(devices.map((app) => rowsOf(app).then((rows) => rows[user])));
      return values.every((value) => value === values[0]) && Object.values(edits).includes(values[0]!) ? values[0] : undefined;
    }, 'aynı anda düzenlemenin birleşmesi', SYNC_TIMEOUT);
    const winner = editors.find((app) => edits[app.name] === winnerValue)!;
    // Bildirim yalnız iki yeni sürüm arasında: eski sürümün hali geçmiş taşımaz, yeni sürüm onu bilinmeyen sayar
    const losers = allNew ? editors.filter((app) => app !== winner) : [];
    note(`aynı anda düzenleme: ${editors.map((app) => `${app.name} (${versionOf(app)})`).join(', ')} düzenledi; kazanan ${winner.name}`);
    for (const app of losers) await waitFor(async () => (await conflictsOf(app, id)).length > 0, `${app.name}: çakışma bildirimi`, 60_000);
    // Geç gelen kopyalar (aktarma) yeni bildirim doğurmamalı
    for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
    await sleep(10_000);
    const keys: Record<string, string> = {};
    for (const app of devices.filter((candidate) => versionOf(candidate) === 'yeni')) {
      const found = await patiently(app, 'çakışmalar', () => conflictsOf(app, id));
      note(`${app.name} (yeni): bu kayıtta ${found.length} çakışma`);
      expect.soft(found.length, `${app.name}: çakışma sayısı`).toBe(losers.includes(app) ? 1 : 0);
      if (found[0]) keys[app.name] = found[0];
    }
    let final = winnerValue!;
    if (losers.length > 0) {
      for (const app of losers) {
        const passwords = await app.vault<{ lost?: string; current?: string }>(`app.conflictPasswords(${JSON.stringify(keys[app.name])})`);
        expect.soft(passwords, `${app.name}: saklanan hal ve kasadaki`).toEqual({ lost: edits[app.name], current: winnerValue });
      }
      // Arayüz: kasada not, karşılaştırma; ilk kaybeden kendi halini geri yükler, ötekiler kasadakini korur
      for (const [index, app] of losers.entries()) {
        await app.run(`(location.hash = '#/kasa', true)`);
        await app.waitFor(`document.body.innerText.includes('kaydı iki cihazda aynı anda değişti')`, `${app.name}: kasadaki not`, 20_000);
        await sleep(800);
        saveShot(`${PLAN!.sira}-${PLAN!.asama}-${app.name}-cakisma-not`, await app.screenshot().catch(() => Buffer.alloc(0)));
        await app.run(`__uu.click('Karşılaştır')`);
        const action = index === 0 ? 'Bu cihazdakini geri yükle' : 'Kasadakini koru';
        await app.waitFor(`!!__uu.button(${JSON.stringify(action)})`, `${app.name}: karşılaştırma penceresi`, 20_000);
        await sleep(800);
        saveShot(`${PLAN!.sira}-${PLAN!.asama}-${app.name}-cakisma-karsilastir`, await app.screenshot().catch(() => Buffer.alloc(0)));
        await app.run(`__uu.click(${JSON.stringify(action)})`);
        await waitFor(async () => (await conflictsOf(app, id)).length === 0, `${app.name}: ${action}`, 20_000);
      }
      final = edits[losers[0]!.name]!;
      for (const app of devices) await app.vault('app.syncNow()').catch(() => undefined);
      for (const app of devices) await waitFor(async () => (await rowsOf(app))[user] === final, `${app.name}: geri yüklenen hal`, SYNC_TIMEOUT);
      // Geri yükleme kazananın halini ezer ama onu görmüştür: kimse yeniden bildirmez
      await sleep(10_000);
      for (const app of devices) {
        expect.soft(await patiently(app, 'çakışmalar', () => conflictsOf(app, id)), `${app.name}: geri yüklemeden sonra çakışma`).toEqual([]);
      }
      const kept = losers.slice(1).map((app) => app.name);
      note(
        `aynı anda düzenleme: ${losers[0]!.name} arayüzden kendi halini geri yükledi, her cihaza ulaştı${kept.length > 0 ? `; ${kept.join(', ')} kasadakini korudu` : ''}; yeni çakışma yok`,
      );
    }
    // Kaydın son hali sonraki aşamalara
    state.olusturulan[user] = final;
    for (const app of devices) state.cihazlar[app.name]!.kayitlar[user] = final;
    saveState();
  }, 900_000);
});
