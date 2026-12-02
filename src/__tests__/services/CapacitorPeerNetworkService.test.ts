// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { SealedEnvelope } from '../../core';
import { CapacitorPeerNetworkService, PeerNetworkPlugin } from '../../services/peerNetwork/CapacitorPeerNetworkService';
import type { PeerMessage } from '../../services/peerNetwork/PeerNetworkService';

const zarf = (icerik: string) => ({ icerik }) as unknown as SealedEnvelope;
const ilan = { instanceName: 'abc123', txt: { v: '1', t0: 'etiket' } };

function sahteEklenti(exchangeReply = '{"envelope":null,"failed":false}') {
  const dinleyiciler = new Map<string, (event: never) => void>();
  const cagrilar: Array<[string, unknown]> = [];
  const kaydet =
    (ad: string) =>
    async (options?: unknown): Promise<void> => {
      cagrilar.push([ad, options]);
    };
  const plugin: PeerNetworkPlugin = {
    serve: kaydet('serve'),
    updateAdvertisement: kaydet('updateAdvertisement'),
    stop: kaydet('stop'),
    browse: kaydet('browse'),
    stopBrowse: kaydet('stopBrowse'),
    reply: kaydet('reply'),
    localNetwork: async () => ({ state: 'denied' }),
    recheck: kaydet('recheck'),
    exchange: async (options) => {
      cagrilar.push(['exchange', options]);
      return { reply: exchangeReply };
    },
    addListener: (async (event: string, listener: (event: never) => void) => {
      dinleyiciler.set(event, listener);
      return { remove: async () => undefined };
    }) as PeerNetworkPlugin['addListener'],
  };
  const yay = (event: string, data: unknown) => dinleyiciler.get(event)?.(data as never);
  const cevaplar = () => cagrilar.filter(([ad]) => ad === 'reply').map(([, options]) => options as { id: string; reply: string });
  return { plugin, cagrilar, yay, cevaplar };
}

describe('CapacitorPeerNetworkService - yerel ağ eklentisi köprüsü', () => {
  it('gelen zarf çekirdeğe verilmeli, cevabı masaüstüyle aynı biçimde dönmeli', async () => {
    const { plugin, yay, cevaplar } = sahteEklenti();
    const ag = new CapacitorPeerNetworkService(plugin);
    const handler = vi.fn(async (envelope: PeerMessage) => zarf(`cevap:${(envelope as unknown as { icerik: string }).icerik}`));
    await ag.serve(ilan, handler);

    yay('istek', { id: 'istek-1', envelope: JSON.stringify(zarf('merhaba')) });

    await vi.waitFor(() => expect(cevaplar()).toHaveLength(1));
    expect(handler).toHaveBeenCalledWith(zarf('merhaba'));
    expect(cevaplar()[0]).toEqual({ id: 'istek-1', reply: JSON.stringify({ envelope: zarf('cevap:merhaba'), failed: false }) });
  });

  it('işlenemeyen istek ayrıntı vermeden başarısız cevaplanmalı; durdurulduktan sonra da', async () => {
    const { plugin, yay, cevaplar } = sahteEklenti();
    const ag = new CapacitorPeerNetworkService(plugin);
    await ag.serve(ilan, async () => {
      throw new Error('gizli ayrıntı');
    });

    yay('istek', { id: 'a', envelope: '{bozuk' });
    yay('istek', { id: 'b', envelope: JSON.stringify(zarf('x')) });
    await ag.stop();
    yay('istek', { id: 'c', envelope: JSON.stringify(zarf('y')) });

    await vi.waitFor(() => expect(cevaplar()).toHaveLength(3));
    for (const cevap of cevaplar()) {
      expect(JSON.parse(cevap.reply)).toEqual({ envelope: null, failed: true });
    }
  });

  it('bulunan eş, isteyen taramaya iletilmeli; durdurulan tarama bildirim almamalı', async () => {
    const { plugin, cagrilar, yay } = sahteEklenti();
    const ag = new CapacitorPeerNetworkService(plugin);
    const birinci = vi.fn();
    const ikinci = vi.fn();
    const birinciyiDurdur = await ag.browse(birinci);
    await ag.browse(ikinci);
    const [ilkId, ikinciId] = cagrilar.filter(([ad]) => ad === 'browse').map(([, options]) => (options as { id: string }).id);

    yay('bulundu', { browseId: ilkId, address: 'bonjour:xyz', txt: { v: '1' } });
    birinciyiDurdur();
    yay('bulundu', { browseId: ilkId, address: 'bonjour:baska', txt: {} });
    yay('bulundu', { browseId: ikinciId, address: 'bonjour:abc', txt: { t0: 'e' } });

    expect(birinci.mock.calls).toEqual([[{ address: 'bonjour:xyz', txt: { v: '1' } }]]);
    expect(ikinci.mock.calls).toEqual([[{ address: 'bonjour:abc', txt: { t0: 'e' } }]]);
    expect(cagrilar).toContainEqual(['stopBrowse', { id: ilkId }]);
  });

  it('alışverişte zarf metin olarak gitmeli; karşı taraf başarısızsa hata fırlatılmalı', async () => {
    const basarili = sahteEklenti(JSON.stringify({ envelope: zarf('cevap'), failed: false }));
    const ag = new CapacitorPeerNetworkService(basarili.plugin);
    const uc = { address: 'bonjour:mac', txt: {} };

    expect(await ag.exchange(uc, zarf('istek'))).toEqual(zarf('cevap'));
    expect(basarili.cagrilar).toContainEqual(['exchange', { address: 'bonjour:mac', envelope: JSON.stringify(zarf('istek')) }]);

    const basarisiz = new CapacitorPeerNetworkService(sahteEklenti('{"envelope":null,"failed":true}').plugin);
    await expect(basarisiz.exchange(uc, zarf('istek'))).rejects.toThrow('Karşı cihaz isteği işleyemedi.');
  });
});
