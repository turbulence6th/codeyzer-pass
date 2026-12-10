// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { conflictInfo, differingFields } from '../../app/recordConflicts';
import { VaultApp } from '../../app/VaultApp';
import { HybridLogicalClock } from '../../core';
import type { RecordConflict, RecordPayload } from '../../core';
import { kayit, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

const acik: VaultApp[] = [];

function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

const damga = (nodeId: string, wallMs: number) => HybridLogicalClock.format({ wallMs, counter: 0, nodeId });
const cakisma = (): RecordConflict => ({
  lost: { v: 1, id: 'kayit-1', hlc: damga('mac', 1_000), deleted: false, iv: 'iv', ciphertext: 'ct' },
  winner: damga('telefon', 2_000),
  at: 3_000,
});
const hal = (parola: string, ek: Partial<RecordPayload['metadata']> = {}): RecordPayload => ({
  data: { kullaniciAdi: 'deniz', parola },
  metadata: { serviceName: 'GitHub', url: 'github.com', ...ek },
});

describe('Aynı anda düzenleme: arayüzün bilgisi (inceleme bulgusu S7)', () => {
  it('son değişiklik zamanı dışında aynı iki hal çakışma sayılmamalı', () => {
    const ezilen = hal('s1', { lastUpdated: '2026-12-10T10:00:00.000Z' });
    const kasadaki = hal('s1', { lastUpdated: '2026-12-10T11:00:00.000Z' });

    expect(differingFields(ezilen, kasadaki)).toEqual([]);
    expect(conflictInfo('k', cakisma(), ezilen, kasadaki)).toBeUndefined();
  });

  it('farklı alanlar gösterim sırasıyla verilmeli; görünmeyen ayrıntı "other" olmalı; parola arayüze gitmemeli', () => {
    const ezilen = hal('mac-parolasi', { url: 'github.com/login', androidCerts: { 'com.github.android': ['AA:BB'] } });
    const kasadaki = { ...hal('telefon-parolasi'), data: { kullaniciAdi: 'deniz', parola: 'telefon-parolasi', otp: 'otpauth://totp/x?secret=JBSWY3DP' } };

    const bilgi = conflictInfo('k', cakisma(), ezilen, kasadaki);

    expect(bilgi?.differs).toEqual(['url', 'parola', 'otp', 'other']);
    expect(bilgi?.lost).toMatchObject({ url: 'github.com/login', parola: true, otp: false });
    expect(bilgi?.current).toMatchObject({ url: 'github.com', parola: true, otp: true });
    expect(JSON.stringify(bilgi)).not.toContain('parolasi');
    expect(JSON.stringify(bilgi)).not.toContain('JBSWY3DP');
    expect(bilgi).toMatchObject({ key: 'k', id: 'kayit-1', title: 'GitHub', lostAt: 1_000, winner: { deviceId: 'telefon', at: 2_000 } });
  });

  it('kayıt başka cihazda silindiyse kasadaki hal olmamalı, bilgi bu cihazdakinden kurulmalı', () => {
    const bilgi = conflictInfo('k', cakisma(), hal('mac-parolasi', { serviceName: 'GitLab' }));

    expect(bilgi?.current).toBeUndefined();
    expect(bilgi?.title).toBe('GitLab');
    expect(bilgi?.differs).toEqual([]);
  });
});

describe('VaultApp - aynı anda düzenleme (inceleme bulgusu S7)', () => {
  /** Eşleşmiş Mac ve telefon, kasada GitHub; sonra aynı ağdan çıkarlar. */
  async function ayriDusmus() {
    const hub = new NetworkHub();
    const mac = testPlatform({ network: hub.join() });
    const telefon = testPlatform({ network: hub.join() });
    const a = uygulama(mac.platform);
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 'ilk', 'github.com'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(telefon.platform);
    await b.start();
    const katilim = b.joinWithCode('Pixel 8', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => b.getState().records.length === 1 && !esitleniyor(a, b));
    hub.connected = false;
    const id = a.getState().records[0].id;
    return { hub, mac, telefon, a, b, id };
  }

  const esitleniyor = (...apps: VaultApp[]) => apps.some((app) => app.getState().devices.some((device) => device.syncing));
  /** İki cihazdaki kayıtlar aynı halde (damgalarıyla). */
  const ayni = (a: VaultApp, b: VaultApp) =>
    JSON.stringify(a.getState().records.map((record) => [record.id, record.hlc])) === JSON.stringify(b.getState().records.map((record) => [record.id, record.hlc]));
  /** Yeniden aynı ağdalar: tarama yeniden kurulur (uyanma), eşitleme biter. */
  const birlestir = async (hub: NetworkHub, a: VaultApp, b: VaultApp) => {
    hub.connected = true;
    a.onWake();
    b.onWake();
    await waitFor(() => ayni(a, b) && !esitleniyor(a, b));
  };
  const parolasi = async (app: VaultApp, id: string) => (await app.revealRecord(id)).data.parola;
  /** İki cihaz aynı kaydı birbirini görmeden değiştirir (telefonunki sonra), sonra yeniden aynı ağdadırlar. */
  async function ayniAnda(macParolasi: string, telefonParolasi: string) {
    const kurulum = await ayriDusmus();
    const { hub, a, b, id } = kurulum;
    await a.saveRecord({ data: { parola: macParolasi } }, id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.saveRecord({ data: { parola: telefonParolasi } }, id);
    await birlestir(hub, a, b);
    return kurulum;
  }

  it('ezilen değişiklik değişikliği yapan cihazda bildirilmeli; geri yüklenince her cihaza gitmeli, geri alınabilmeli', async () => {
    const { a, b, id } = await ayniAnda('mac-parolasi', 'telefon-parolasi');

    // Son yazan kazandı: iki cihazda da telefonunki
    await waitFor(() => a.getState().conflicts.length === 1);
    expect(await parolasi(a, id)).toBe('telefon-parolasi');
    expect(b.getState().conflicts).toEqual([]);
    const [bilgi] = a.getState().conflicts;
    expect(bilgi).toMatchObject({ id, title: 'GitHub', differs: ['parola'], winner: { deviceId: b.getState().self?.deviceId } });
    expect(await a.conflictPasswords(bilgi.key)).toEqual({ lost: 'mac-parolasi', current: 'telefon-parolasi' });

    await a.restoreConflict(bilgi.key);

    expect(a.getState().conflicts).toEqual([]);
    expect(await parolasi(a, id)).toBe('mac-parolasi');
    await waitFor(() => ayni(a, b) && !esitleniyor(a, b));
    expect(await parolasi(b, id)).toBe('mac-parolasi');
    // Geri yükleme kasadakinin üstüne yazıldı: telefonda çakışma yok
    expect(b.getState().conflicts).toEqual([]);
    // Kasadaki hal birkaç dakika geri alınabilir
    expect(await a.undoUpdate(id)).toBe('undone');
    expect(await parolasi(a, id)).toBe('telefon-parolasi');
  });

  it('iki cihaz aynı değişikliği yaptıysa bildirilmemeli; saklanan hal sessizce atılmalı', async () => {
    const { a, mac, id } = await ayniAnda('ayni-parola', 'ayni-parola');

    // Eşitlendi (damgalar aynı); Mac'in değişikliği ezildi ama içeriği kasadakiyle aynı
    expect(await parolasi(a, id)).toBe('ayni-parola');
    await waitFor(() => mac.storage.items.get('test.cakismalar') === '[]');
    expect(a.getState().conflicts).toEqual([]);
  });

  it('kasadaki hal seçilince saklanan hal silinmeli; kilitte bellekten bırakılıp açılınca yeniden gösterilmeli', async () => {
    const { a, mac, id } = await ayniAnda('mac-parolasi', 'telefon-parolasi');
    await waitFor(() => a.getState().conflicts.length === 1);

    a.lock();
    expect(a.getState().conflicts).toEqual([]);
    await a.unlock();
    expect(a.getState().conflicts).toHaveLength(1);
    // Saklanan hal yerel anahtarla şifreli: diskte açık parola yok
    expect(mac.storage.items.get('test.cakismalar')).not.toContain('mac-parolasi');

    await a.keepCurrent(a.getState().conflicts[0].key);

    expect(a.getState().conflicts).toEqual([]);
    expect(mac.storage.items.get('test.cakismalar')).toBe('[]');
    expect(await parolasi(a, id)).toBe('telefon-parolasi');
  });

  it('başka cihazda silinen kayıttaki değişiklik geri getirilebilmeli', async () => {
    const { hub, a, b, id } = await ayriDusmus();
    await a.saveRecord({ data: { parola: 'mac-parolasi' } }, id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.deleteRecord(id);
    await birlestir(hub, a, b);
    await waitFor(() => a.getState().conflicts.length === 1 && a.getState().records.length === 0);
    expect(a.getState().conflicts[0].current).toBeUndefined();

    await a.restoreConflict(a.getState().conflicts[0].key);

    expect(a.getState().records.map((record) => record.id)).toEqual([id]);
    await waitFor(() => b.getState().records.length === 1);
    expect(await parolasi(b, id)).toBe('mac-parolasi');
  });

  it('bu cihazdaki kasa silinince saklanan haller de silinmeli', async () => {
    const { a, mac } = await ayniAnda('mac-parolasi', 'telefon-parolasi');
    await waitFor(() => a.getState().conflicts.length === 1);

    await a.resetDevice();

    expect(mac.storage.items.has('test.cakismalar')).toBe(false);
  });
});
