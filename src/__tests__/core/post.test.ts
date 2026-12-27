// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { sealEnvelope } from '@/core/crypto/envelope';
import { utf8ToBytes } from '@/core/encoding';
import { SyncProtocolError, UntrustedDeviceError } from '@/core/errors';
import { derivePostKey, isPostFrame, openPostReply, openPostRequest, sealPostReply, sealPostRequest } from '@/core/post';
import { base64UrlToBytes, bytesToBase64Url } from '@/core/encoding';
import type { EngineChange } from '@/core/sync/SyncEngine';
import { knowledgeDigest } from '@/core/sync/knowledge';
import { cihazOlustur, eslestir, flipByte, ozet, senkronize, parolaKaydi } from './coreTestHelpers';

describe('Mektuplar: kasa kilitliyken eşitleme için tek yönlü güncelleme', () => {
  it('mektup alıcıda açılıp birleştirilmeli; tekrar gelmesi bir şey değiştirmemeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const kayit = await mac.engine.save(parolaKaydi('GitHub'));

    const mektup = await mac.engine.sealUpdate(iphone.engine.deviceId, [kayit], []);
    const kablodan = JSON.parse(JSON.stringify(mektup));
    expect(await iphone.engine.receiveLetter(kablodan)).toEqual({ sender: mac.engine.deviceId, changed: true });
    expect(await ozet(iphone)).toEqual(await ozet(mac));

    // Aynı mektup yeniden (ör. kilitliyken ikinci kez alınıp kutuya konmuş) gelirse etkisizdir
    await iphone.engine.receiveLetter(kablodan);
    expect(await iphone.engine.list()).toHaveLength(1);
  });

  it('eski mektup daha yeni kaydı ezmemeli (son yazan kazanır)', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const ilk = await mac.engine.save(parolaKaydi('GitHub', 'eski'));
    const eskiMektup = await mac.engine.sealUpdate(iphone.engine.deviceId, [ilk], []);
    mac.saat.ilerlet(1000);
    const yeni = await mac.engine.save(parolaKaydi('GitHub', 'yeni'), ilk.id);
    await iphone.engine.receiveLetter(await mac.engine.sealUpdate(iphone.engine.deviceId, [yeni], []));

    await iphone.engine.receiveLetter(eskiMektup);
    expect((await iphone.engine.get(ilk.id))?.payload?.data.parola).toBe('yeni');
  });

  it('güvenilmeyen ya da listeden çıkarılmış cihazın mektubu reddedilmeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    const yabanci = await cihazOlustur('Yabancı', 'android');
    await eslestir(mac, iphone);
    await yabanci.engine.pairWith(iphone.identity.publicInfo);
    const sahte = await yabanci.engine.sealUpdate(iphone.engine.deviceId, [await yabanci.engine.save(parolaKaydi('Sahte'))], []);
    await expect(iphone.engine.receiveLetter(sahte)).rejects.toBeInstanceOf(UntrustedDeviceError);

    const mektup = await mac.engine.sealUpdate(iphone.engine.deviceId, [await mac.engine.save(parolaKaydi('GitHub'))], []);
    await iphone.engine.removeDevice(mac.engine.deviceId);
    await expect(iphone.engine.receiveLetter(mektup)).rejects.toBeInstanceOf(UntrustedDeviceError);
    expect(await iphone.engine.list()).toEqual([]);
  });

  it('mektup ile oturumlu mesajlar birbirinin yerine kullanılamamalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const mektup = await mac.engine.sealUpdate(iphone.engine.deviceId, [await mac.engine.save(parolaKaydi('GitHub'))], []);
    await expect(iphone.engine.receive(mektup)).rejects.toBeInstanceOf(SyncProtocolError);

    const ozetMesaji = await mac.engine.startSync(iphone.engine.deviceId);
    await expect(iphone.engine.receiveLetter(ozetMesaji)).rejects.toBeInstanceOf(SyncProtocolError);
  });

  it('24 saatten fazla ileri tarihli kayıt mektupla da kabul edilmemeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    mac.saat.ilerlet(25 * 60 * 60 * 1000);
    const ileri = await mac.engine.save(parolaKaydi('Gelecek'));
    await iphone.engine.receiveLetter(await mac.engine.sealUpdate(iphone.engine.deviceId, [ileri], []));
    expect(await iphone.engine.list()).toEqual([]);
  });

  it('durum mektubu gönderenin elindekilerin kısa özetini taşımalı (bütün kasanın listesini değil), alıcının kasasını değiştirmemeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    await iphone.engine.save(parolaKaydi('GitHub'));

    const durum = await iphone.engine.sealStatus(mac.engine.deviceId);
    const acilan = await mac.engine.receiveLetter(JSON.parse(JSON.stringify(durum)));
    expect(acilan.sender).toBe(iphone.engine.deviceId);
    expect(acilan.status).toEqual({ records: [], ops: [], digest: await knowledgeDigest(iphone.engine.knowledge()) });
    expect(acilan.changed).toBe(false);
    expect(await mac.engine.list()).toEqual([]);
    // Güvenilmeyen göndericinin durumu da reddedilir
    const yabanci = await cihazOlustur('Yabancı', 'android');
    await yabanci.engine.pairWith(mac.identity.publicInfo);
    await expect(mac.engine.receiveLetter(await yabanci.engine.sealStatus(mac.engine.deviceId))).rejects.toBeInstanceOf(UntrustedDeviceError);
  });

  it('önceki sürümün bütün özetli durum mektubu da açılmalı; geçersiz kısa özet atlanmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);
    const kayit = await iphone.engine.save(parolaKaydi('GitHub'));
    const mektup = (govde: object) =>
      sealEnvelope(iphone.identity, mac.identity.publicInfo, utf8ToBytes(JSON.stringify({ type: 'status', sentAt: 1, ...govde })));

    const eski = await mac.engine.receiveLetter(await mektup({ records: [[kayit.id, kayit.hlc]], ops: ['islem-1'] }));
    expect(eski.status).toEqual({ records: [[kayit.id, kayit.hlc]], ops: ['islem-1'] });
    const bozuk = await mac.engine.receiveLetter(await mektup({ records: [], ops: [], digest: 'kısa' }));
    expect(bozuk.status).toEqual({ records: [], ops: [] });
  });

  it('kalıcı her değişiklik kaynağıyla bildirilmeli: yerel yazma, silme, eşleşme ve karşıdan gelen', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await cihazOlustur('iPhone', 'ios');
    const degisiklikler: EngineChange[] = [];
    iphone.engine.onChange((degisiklik) => degisiklikler.push(degisiklik));

    await eslestir(mac, iphone);
    const yerel = await iphone.engine.save(parolaKaydi('Slack'));
    await iphone.engine.remove(yerel.id);
    await mac.engine.save(parolaKaydi('GitHub'));
    await senkronize(mac, iphone);

    expect(degisiklikler.map(({ records, ops, from }) => ({ kayit: records.length, islem: ops.length, from }))).toEqual([
      { kayit: 0, islem: 1, from: undefined },
      { kayit: 1, islem: 0, from: undefined },
      { kayit: 1, islem: 0, from: undefined },
      { kayit: 0, islem: 1, from: mac.engine.deviceId },
      { kayit: 1, islem: 0, from: mac.engine.deviceId },
    ]);
    expect(degisiklikler[2].records[0]).toMatchObject({ id: yerel.id, deleted: true });
    expect(degisiklikler[4].records[0].payload?.metadata.serviceName).toBe('GitHub');
  });
});

describe('Posta çerçevesi: ağ sırlarıyla kilitliyken mektup alışverişi', () => {
  async function ikili() {
    const mac = await DeviceIdentity.create('Mac', 'macos');
    const iphone = await DeviceIdentity.create('iPhone', 'ios');
    const anahtar = await derivePostKey(mac.identity, iphone.identity.publicInfo);
    return { mac: mac.identity, iphone: iphone.identity, anahtar };
  }

  it('iki taraf aynı posta anahtarını türetmeli; keşif anahtarından farklı olmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    expect(await derivePostKey(iphone, mac.publicInfo)).toEqual(anahtar);
    const { deriveDiscoveryKey } = await import('@/core/discovery');
    expect(await deriveDiscoveryKey(mac, iphone.publicInfo)).not.toEqual(anahtar);
  });

  it('istek doğru eşin anahtarıyla açılmalı, cevap sadece o isteğe bağlı olmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const baska = await DeviceIdentity.create('Android', 'android');
    const baskaAnahtar = await derivePostKey(mac, baska.identity.publicInfo);

    const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [] });
    expect(isPostFrame(JSON.parse(JSON.stringify(istek.frame)))).toBe(true);
    const acilan = await openPostRequest(
      [
        { peerId: baska.identity.deviceId, key: baskaAnahtar },
        { peerId: iphone.deviceId, key: anahtar },
      ],
      mac.deviceId,
      istek.frame
    );
    expect(acilan).toMatchObject({ peerId: iphone.deviceId, id: istek.id, request: { type: 'getir' } });

    const cevap = await sealPostReply(anahtar, acilan.id, { type: 'getir', letters: [], unlocked: false, more: false });
    expect(await openPostReply(anahtar, istek.id, 'getir', cevap)).toEqual({ type: 'getir', letters: [], unlocked: false, more: false });

    // Eski bir cevap yeni isteğe yapıştırılamaz
    const yeniIstek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [] });
    await expect(openPostReply(anahtar, yeniIstek.id, 'getir', cevap)).rejects.toBeInstanceOf(SyncProtocolError);
    await expect(openPostReply(anahtar, istek.id, 'birak', cevap)).rejects.toBeInstanceOf(SyncProtocolError);
  });

  it('yabancı anahtar, kurcalanmış çerçeve ve geri yansıtılan istek reddedilmeli', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const yabanci = await DeviceIdentity.create('Yabancı', 'android');
    const yabanciAnahtar = await derivePostKey(yabanci.identity, mac.publicInfo);
    const anahtarlar = [{ peerId: iphone.deviceId, key: anahtar }];

    const yabanciIstek = await sealPostRequest(yabanciAnahtar, yabanci.identity.deviceId, { type: 'birak', letters: [] });
    await expect(openPostRequest(anahtarlar, mac.deviceId, yabanciIstek.frame)).rejects.toBeInstanceOf(SyncProtocolError);

    const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'birak', letters: [] });
    await expect(
      openPostRequest(anahtarlar, mac.deviceId, { ...istek.frame, posta: flipByte(istek.frame.posta) })
    ).rejects.toBeInstanceOf(SyncProtocolError);

    // Mac'in iPhone'a gönderdiği istek Mac'e geri yansıtılırsa: anahtar aynı ama gönderen kendisi
    const macIstegi = await sealPostRequest(anahtar, mac.deviceId, { type: 'getir', records: [], ops: [], have: [] });
    await expect(openPostRequest(anahtarlar, mac.deviceId, macIstegi.frame)).rejects.toBeInstanceOf(SyncProtocolError);

    // Gönderen başka bir eşmiş gibi davranamaz
    const kilik = await sealPostRequest(anahtar, 'baska-cihaz', { type: 'getir', records: [], ops: [], have: [] });
    await expect(openPostRequest(anahtarlar, mac.deviceId, kilik.frame)).rejects.toBeInstanceOf(SyncProtocolError);
  });

  it('istek, kimliği doğrulanmadan önce her eşin anahtarıyla bütünüyle çözülmemeli: yalnız açabilecek anahtar tam denenir (inceleme bulgusu G8)', async () => {
    const { mac, iphone, anahtar } = await ikili();
    // 50 eş ve 4 MB'lık çöp çerçeve; baytlar sabit, sonuç her koşuda aynı
    const anahtarlar = Array.from({ length: 50 }, (_, i) => ({ peerId: `es-${i}`, key: new Uint8Array(32).fill(i + 1) }));
    const cop = Uint8Array.from({ length: 4 * 1024 * 1024 }, (_, i) => (i * 31 + 7) & 0xff);
    const cozme = vi.spyOn(globalThis.crypto.subtle, 'decrypt');
    const tamCozmeler = () => cozme.mock.calls.filter(([algoritma]) => (algoritma as Algorithm).name === 'AES-GCM').length;
    try {
      await expect(openPostRequest(anahtarlar, mac.deviceId, { v: 1, posta: bytesToBase64Url(cop) })).rejects.toBeInstanceOf(SyncProtocolError);
      // Her anahtarla yalnız ilk blok açıldı (AES-CTR, 16 bayt); çerçevenin bütünü hiçbir anahtarla çözülmedi
      expect(tamCozmeler()).toBe(0);
      expect(cozme).toHaveBeenCalledTimes(50);

      // Gerçek istek yine doğru eşin anahtarıyla açılır
      const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [] });
      const acilan = await openPostRequest([...anahtarlar, { peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
      expect(acilan.peerId).toBe(iphone.deviceId);
    } finally {
      cozme.mockRestore();
    }
  });

  it('istek ve cevap kısa özeti, bırakma cevabı kilit ve bekleyen mektup bilgisini taşıyabilmeli; önceki sürümün alansız istek ve cevabı da açılmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const anahtarlar = [{ peerId: iphone.deviceId, key: anahtar }];
    const ozet = 'a'.repeat(43);
    const onunki = 'b'.repeat(43);

    const getir = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [], digest: ozet });
    expect((await openPostRequest(anahtarlar, mac.deviceId, getir.frame)).request).toEqual({
      type: 'getir',
      records: [],
      ops: [],
      have: [],
      digest: ozet,
    });
    const birak = await sealPostRequest(anahtar, iphone.deviceId, { type: 'birak', letters: [], digest: ozet });
    expect((await openPostRequest(anahtarlar, mac.deviceId, birak.frame)).request).toEqual({ type: 'birak', letters: [], digest: ozet });
    // Geçersiz özet yok sayılır: istek bugünkü gibi işlenir
    const bozuk = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [], digest: 'kısa' });
    expect((await openPostRequest(anahtarlar, mac.deviceId, bozuk.frame)).request).not.toHaveProperty('digest');

    const getirildi = await sealPostReply(anahtar, getir.id, { type: 'getir', letters: [], unlocked: true, more: false, digest: onunki });
    expect(await openPostReply(anahtar, getir.id, 'getir', getirildi)).toEqual({
      type: 'getir',
      letters: [],
      unlocked: true,
      more: false,
      digest: onunki,
    });
    const birakildi = await sealPostReply(anahtar, birak.id, { type: 'birak', accepted: 2, digest: onunki, unlocked: false, pending: true });
    expect(await openPostReply(anahtar, birak.id, 'birak', birakildi)).toEqual({
      type: 'birak',
      accepted: 2,
      digest: onunki,
      unlocked: false,
      pending: true,
    });
    const bozukCevap = await sealPostReply(anahtar, getir.id, { type: 'getir', letters: [], unlocked: true, more: false, digest: 'kısa' });
    expect(await openPostReply(anahtar, getir.id, 'getir', bozukCevap)).not.toHaveProperty('digest');

    // Önceki sürüm: alanlar yok
    const eski = await sealPostReply(anahtar, birak.id, { type: 'birak', accepted: 1 });
    expect(await openPostReply(anahtar, birak.id, 'birak', eski)).toEqual({ type: 'birak', accepted: 1 });
  });

  it('cevap cevaplayanın saatini taşıyabilmeli: geçersiz saat yok sayılır, önceki sürümün cevabında yoktur (inceleme bulgusu S15)', async () => {
    const { iphone, anahtar } = await ikili();
    const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [] });
    const an = 1_765_000_000_000;

    const getirildi = await sealPostReply(anahtar, istek.id, { type: 'getir', letters: [], unlocked: false, more: false, at: an });
    expect(await openPostReply(anahtar, istek.id, 'getir', getirildi)).toEqual({ type: 'getir', letters: [], unlocked: false, more: false, at: an });
    const birakildi = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, at: an });
    expect(await openPostReply(anahtar, istek.id, 'birak', birakildi)).toEqual({ type: 'birak', accepted: 0, at: an });
    for (const bozuk of [-1, 1.5, Number.MAX_VALUE, '1765000000000']) {
      const cevap = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, at: bozuk as number });
      expect(await openPostReply(anahtar, istek.id, 'birak', cevap)).not.toHaveProperty('at');
    }
  });

  it('istek ve cevap gönderenin tablosunu taşıyabilmeli (geçişli iddialar ve okunan kutular); önceki sürümün tablosuz çerçevesi de açılmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const D = 'A'.repeat(43);
    const seen = [{ d: D, by: [mac.deviceId, 'B'.repeat(22)] }];
    for (const request of [
      { type: 'getir' as const, records: [], ops: [], have: [], digest: D, seen, boxes: ['drive'] },
      { type: 'birak' as const, letters: [], digest: D, seen, boxes: [] },
    ]) {
      const istek = await sealPostRequest(anahtar, iphone.deviceId, request);
      expect((await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame)).request).toEqual(request);
    }
    const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'getir', records: [], ops: [], have: [] });
    const getirildi = await sealPostReply(anahtar, istek.id, { type: 'getir', letters: [], unlocked: true, more: false, seen, boxes: ['icloud', 'drive'] });
    expect(await openPostReply(anahtar, istek.id, 'getir', getirildi)).toEqual({ type: 'getir', letters: [], unlocked: true, more: false, seen, boxes: ['icloud', 'drive'] });
    const birakildi = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, seen, boxes: [] });
    expect(await openPostReply(anahtar, istek.id, 'birak', birakildi)).toEqual({ type: 'birak', accepted: 0, seen, boxes: [] });
    // Tablosuz (önceki sürüm): alan yok
    const eski = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0 });
    expect(await openPostReply(anahtar, istek.id, 'birak', eski)).toEqual({ type: 'birak', accepted: 0 });
  });

  it('bozuk tablo girdisi atlanmalı, fazlası kırpılmalı, çerçeve yine açılmalı: ilk beş iddia, iddia başına ilk 256 cihaz, ilk sekiz kutu', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const D = 'A'.repeat(43);
    const by = Array.from({ length: 300 }, (_, i) => `c${i}`);
    const istek = await sealPostRequest(anahtar, iphone.deviceId, {
      type: 'getir',
      records: [],
      ops: [],
      have: [],
      seen: [{ d: 'kısa', by: ['x'] }, { d: D, by: 'x' }, ...Array.from({ length: 9 }, () => ({ d: D, by }))] as never,
      boxes: ['drive', 'Büyük', '', ...Array.from({ length: 20 }, (_, i) => `k${i}`)] as never,
    });
    const { request } = await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
    expect(request.type === 'getir' && request.seen).toHaveLength(5);
    expect(request.type === 'getir' && request.seen?.[0]?.by).toHaveLength(256);
    expect(request.type === 'getir' && request.boxes?.[0]).toBe('drive');
    expect(request.type === 'getir' && request.boxes?.length).toBeLessThanOrEqual(8);
    for (const bozuk of ['tablo', 42, { d: D }]) {
      const cevap = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, seen: bozuk as never, boxes: bozuk as never });
      expect(await openPostReply(anahtar, istek.id, 'birak', cevap)).toEqual({ type: 'birak', accepted: 0 });
    }
  });

  it('iddianın kaynağı (origin) taşınmalı: yalnız by\'daki cihazlar için ve metinse; bozuksa alan yok sayılmalı, iddia kalmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const D = 'A'.repeat(43);
    const Q = 'B'.repeat(22);
    const K = 'C'.repeat(22);
    const istek = await sealPostRequest(anahtar, iphone.deviceId, {
      type: 'getir',
      records: [],
      ops: [],
      have: [],
      seen: [
        { d: D, by: [mac.deviceId, Q], origin: { [Q]: K, yabanci: K, [mac.deviceId]: 42 } },
        { d: D, by: [Q], origin: 'bozuk' },
      ] as never,
    });
    const { request } = await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
    expect(request.type === 'getir' && request.seen).toEqual([
      { d: D, by: [mac.deviceId, Q], origin: { [Q]: K } },
      { d: D, by: [Q] },
    ]);
  });

  it('istek ve cevap gelen kutularında bekleyenleri (inbox) taşıyabilmeli; bozuk girdi atlanmalı, boş nesne bilgidir, önceki sürümün çerçevesinde yok', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const C = 'C'.repeat(22);
    const H = '000001700000000:000000:abc';
    const istek = await sealPostRequest(anahtar, iphone.deviceId, {
      type: 'getir',
      records: [],
      ops: [],
      have: [],
      boxes: [],
      inbox: { [C]: [['k1', H], ['k2', 'bozuk']], kisa: [['k3', H]] } as never,
    });
    const { request } = await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
    expect(request.inbox).toEqual({ [C]: [['k1', H]] });
    const cevap = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, boxes: [], inbox: {} });
    expect(await openPostReply(anahtar, istek.id, 'birak', cevap)).toEqual({ type: 'birak', accepted: 0, boxes: [], inbox: {} });
    const bozuk = await sealPostReply(anahtar, istek.id, { type: 'birak', accepted: 0, inbox: 'bozuk' as never });
    expect(await openPostReply(anahtar, istek.id, 'birak', bozuk)).toEqual({ type: 'birak', accepted: 0 });
  });

  it('kaynak kimlik biçiminde olmalı: uzun ya da biçimsiz kaynak düşmeli, iddia kalmalı', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const D = 'A'.repeat(43);
    const Q = 'B'.repeat(22);
    const R = 'D'.repeat(22);
    const istek = await sealPostRequest(anahtar, iphone.deviceId, {
      type: 'getir',
      records: [],
      ops: [],
      have: [],
      seen: [{ d: D, by: [Q, R, mac.deviceId], origin: { [Q]: 'C'.repeat(100_000), [R]: 'kısa', [mac.deviceId]: 'E'.repeat(22) } }],
    });
    const { request } = await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
    expect(request.type === 'getir' && request.seen).toEqual([{ d: D, by: [Q, R, mac.deviceId], origin: { [mac.deviceId]: 'E'.repeat(22) } }]);
  });

  it('istek gönderenin anını (at) taşımalı; geçersiz an yok sayılmalı (önceki sürüm yazmaz, okurken atar)', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const ac = async (at: unknown) => {
      const istek = await sealPostRequest(anahtar, iphone.deviceId, { type: 'birak', letters: [], boxes: [], at } as never);
      return (await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame)).request;
    };
    expect(await ac(1_798_000_000_000)).toEqual({ type: 'birak', letters: [], boxes: [], at: 1_798_000_000_000 });
    for (const bozuk of [-1, 1.5, 'şimdi', undefined]) expect(await ac(bozuk)).toEqual({ type: 'birak', letters: [], boxes: [] });
  });

  it('isteğin içindeki geçersiz girdiler atlanmalı, mektuplar çerçeveden olduğu gibi geçmeli', async () => {
    const { mac, iphone, anahtar } = await ikili();
    const mektup = await sealEnvelope(iphone, mac.publicInfo, utf8ToBytes('{}'));
    const istek = await sealPostRequest(anahtar, iphone.deviceId, {
      type: 'birak',
      letters: [mektup, { v: 2 } as never, 'bozuk' as never],
    });
    const acilan = await openPostRequest([{ peerId: iphone.deviceId, key: anahtar }], mac.deviceId, istek.frame);
    expect(acilan.request).toEqual({ type: 'birak', letters: [mektup] });
  });

  it('iPhone\'daki Swift kodunun (otomatik doldurma, arka plan yenilemesi) mühürlediği istek açılmalı', async () => {
    // apple/Sources/CodeyzerKasa/Posta.swift › PostFrame.sealRequest ile üretildi; JSONSerialization "/" işaretini kaçırır
    const anahtar = base64UrlToBytes('lMM8wdm3E7DDf2ftsw8cC1xb_Bzpr8iKet-73AMinz8');
    const cerceve = JSON.parse("{\"v\":1,\"posta\":\"fK1tw5R7XQNnJe75Fofu2lNuPr5Qiu56srsXDxDnRp9PdqkY2edecFv5k4oqiC3lUWmqj3xQxTHagets0bJK0-OZp7Xczf9TXNNcwv3jWnHnSRvTh6FLdpjTpwC7Mtp1oO8e5xj9Zu7vlf8GWBwGZqkItgW8miHVcJFjmXLf6Bgax9Msp1AjK0jsNg_srZAsEsHqg98dhtAYTrvqHMmp6J82dRdpPOXi9BLR0ovcDGgEZMJJ-OWTb5akXCbo8eOyeYjx\"}");
    const acilan = await openPostRequest([{ peerId: 'meEZD-pUFQqeobrfYIl3VA', key: anahtar }], 'hts0U771uyO07n30fh11dA', cerceve);
    expect(acilan).toEqual({
      peerId: 'meEZD-pUFQqeobrfYIl3VA',
      id: 'hHFgu5izP78HXsnnaBIaEw',
      request: { type: 'getir', records: [['kayit/1', '000001700000000:000000:abc']], ops: ['islem-1'], have: ['epk-1'] },
    });
  });
});
