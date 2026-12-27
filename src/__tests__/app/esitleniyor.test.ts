// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { kayit, konusmuyor, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Kartın "Eşitleniyor…"su (POSTA_VE_BULUT.md 3.8 › Kart, peerTalks.ts): yalnız eşle bir şey değişirken görünür. Özetleri aynı bulan
 * güvenlik konuşması (değişiklik yok) kartı "Eşitleniyor…"ya çevirmez; önceden eş her cevap verdiğinde kısa bir an görünüyordu
 * (27 Aralık 2026 incelemesi). İki gerçek uygulama; konuşmayı test açar.
 */
const acik: VaultApp[] = [];
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

interface Baglanti {
  options: { onChange: () => void };
  nearby: Map<string, unknown>;
  isSyncing(peerId: string): boolean;
  syncWith(peerId: string, manual: boolean): Promise<void>;
}
const baglanti = (app: VaultApp) => (app as unknown as { link: Baglanti }).link;
const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;

async function eslesmis() {
  const hub = new NetworkHub();
  const uygulama = () => {
    const app = new VaultApp(testPlatform({ network: hub.join() }).platform, { backupIterations: async () => 1_000, tickMs: 50 });
    acik.push(app);
    return app;
  };
  const a = uygulama();
  const b = uygulama();
  await a.start();
  await a.createVault('A');
  await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  await b.start();
  await a.startInvite();
  const davet = a.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = b.joinWithCode('B', davet.qr);
  await waitFor(() => a.getState().pairing?.stage === 'confirm');
  a.confirmPairing(true);
  await katilim;
  await waitFor(() => [a, b].every((app) => app.getState().devices.length === 2 && konusmuyor(app)), 15_000);
  await a.updateSettings({ autoSync: false });
  await b.updateSettings({ autoSync: false });
  const link = baglanti(a);
  await waitFor(() => link.nearby.has(kimlik(b)) && konusmuyor(a) && konusmuyor(b), 15_000);
  // Arayüz her yenilendiğinde kartın gördüğü
  const gorulen: boolean[] = [];
  const onChange = link.options.onChange;
  link.options.onChange = () => {
    gorulen.push(link.isSyncing(kimlik(b)));
    onChange();
  };
  return { a, b, link, gorulen };
}

describe('"Eşitleniyor…" yalnız bir şey değişirken', () => {
  it('özetleri aynı bulan konuşmada görünmemeli; eşte yeni değişiklik varken görünmeli', { timeout: 30_000 }, async () => {
    const { a, b, link, gorulen } = await eslesmis();
    await link.syncWith(kimlik(b), true);
    gorulen.length = 0;
    await link.syncWith(kimlik(b), true);
    expect(gorulen.length).toBeGreaterThan(0);
    expect(gorulen).not.toContain(true);

    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await link.syncWith(kimlik(b), true);
    expect(a.getState().records.map((record) => record.metadata.serviceName)).toContain('Slack');
    expect(gorulen).toContain(true);
  });
});
