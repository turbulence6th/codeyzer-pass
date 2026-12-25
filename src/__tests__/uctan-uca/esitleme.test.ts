// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startIphone } from './iphone';
import { attachDesktop, createVault, type DesktopApp, type Peer, revealedRecords, startDesktop, userDataOf } from './masaustu';
import { deviceIdOf, describeLetters, DSA_SG, holding, KEM_CT, type LetterFields, letterLog, releaseHold, tapEngine, tapNetwork, untapNetwork } from './mektup';
import { freePort, saveShot, waitFor } from './ortam';
import { sleep } from '../tarayici/chromium';

/**
 * Cihazlar arası eşitleme, uçtan uca: bu bilgisayar (Mac) kasayı kurar, uzak makinelerdeki masaüstü uygulamaları (test
 * kipinde, temiz profille; DevTools portları SSH'la tünelli) ve iPhone simülatörü (iphone.ts) ona katılır ve aynı ağda
 * (mDNS) eşitlenir. Uzak uygulamaları scripts/uctan-uca/calistir.mjs açar ve UCTAN_UCA_UZAK'a yazar:
 * [{ "ad": "win", "devtools": "http://127.0.0.1:<port>" }]; iPhone'un derlemesinin yolu UCTAN_UCA_IPHONE'dadır.
 * Katılacak cihaz yoksa atlanır. Eşleşme QR'sız: Mac'in davetinin değeri katılan cihaza verilir (joinWithCode, kamera yerine);
 * güvenlik kodu iki tarafta aynı olmalı ve Mac'te onaylanır (AGENTS.md 1.5). iPhone varsa ters yön de denenir: bu Mac'te
 * ikinci bir masaüstü (uctan-uca-mac2) QR gösterir, kasası açık simülatör okutur (bilgisayar kamera kullanmaz).
 * Mektuplar test sayfasından dinlenir (mektup.ts): Mac ile iPhone arasındaki mektuplarda karma mühür (kem listesi) ve ML-DSA
 * imzası (sg listesi) iki yönde denetlenir, yalnız algoritma adları ve boyları. Katılan iPhone'un ekranı iki anda (QR sahibinin cevabından
 * önce ve sonra) ve iPhone'un Cihazlar ekranındaki anahtar çelişkisi notu ekran görüntüsüyle denetlenir (9.3).
 * Kilitli gönderen (lockedChange): kayıt eklenip kasa kilitlenir, alıcı o sırada kapalıdır, sonra arka planda (gizli
 * pencere, kasa kilitli) açılır; değişiklik gönderen hiç açılmadan gelmeli. Uzak uygulamayı kapatıp aynı profille yeniden
 * açan betikler koşturucudandır (UCTAN_UCA_UZAK'ta ssh, kapat, ac ve uzak DevTools portu).
 * TEST_STRATEJISI.md 9.6.
 */
/** Uzak test örneği: DevTools adresi; kapatıp yeniden açmak için SSH hedefi, koşturucunun yüklediği iki betik, uzak port. */
interface Remote {
  ad: string;
  devtools: string;
  ssh?: string;
  kapat?: string;
  ac?: string;
  port?: number;
}
const REMOTES = JSON.parse(process.env.UCTAN_UCA_UZAK ?? '[]') as Remote[];
const IPHONE_APP = process.env.UCTAN_UCA_IPHONE;
const JOINERS = [...REMOTES.map((remote) => remote.ad), ...(IPHONE_APP ? ['iph'] : [])];
const SYNC_TIMEOUT = 90_000;
/** Eşitleme adımının süresi: beklemeden uzun (bekleme dolunca hangi cihazda kaldığı yazılsın). */
const STEP_TIMEOUT = SYNC_TIMEOUT + 30_000;
/**
 * Mac'in profili kapatılıp açılırken kalır (kilitli gönderen senaryosunda Mac yeniden açılır): koşunun başında ve sonunda
 * burada silinir.
 */
const MAC_PROFILE = 'uctan-uca-mac';
/**
 * Uyku adımı (UCTAN_UCA_UYKU=1; elle, kullanıcı Mac'i uyutur): kilitli Mac'in değişikliği, Mac uyuyup uyandıktan sonra da
 * gitmeli (9 Aralık 2026: değişiklik 16.34'te yapıldı, Mac 17.52-19.05 kapağı kapalı uyudu, 19.54'te açılan Windows'a Mac'in
 * uygulaması elle açılana kadar gitmedi). Mac kilitlenince test bildirimle uyutulmasını ister, uyanmayı duvar saatindeki
 * boşluktan anlar (uyurken süreç durur), bir dakika sonra alıcıyı açar; mektup bir keşif döneminden (10 dk) uzun beklenir,
 * beklerken her dakika iki tarafın ağ durumu yazılır. Uyku sırasında testin Mac'le DevTools bağlantısı kopar (uygulama çalışır):
 * mektup denetiminden sonraki adımlar o yüzden düşer; yeniden bağlanma yapılmadı (BEKLEYEN_ISLER.md › "Kilitli Mac uykudan sonra
 * değişikliğini vermedi").
 */
const SLEEP_STEP = process.env.UCTAN_UCA_UYKU === '1';
const SLEEP_WAIT = 15 * 60_000;
const AFTER_WAKE = 60_000;
const SLEEP_SYNC_TIMEOUT = 12 * 60_000;

let mac: DesktopApp;
const peers: Peer[] = [];
/** Ters yönde katılan ikinci masaüstü (bu Mac'te, ayrı profil): QR'ı o gösterir, iPhone simülatörü okutur. */
let laptop: DesktopApp | undefined;
/** Ters yön geçmediyse sonraki adımı anlamsız: atlanır. */
let joinedReverse = false;
/** Katılma adımı geçmediyse sonraki adımlar anlamsız: atlanır. */
let joinedAll = false;

/** Eşleşmenin iki taraftaki durumu (hata iletisine): aşama ve ileti; QR'ın değeri yazılmaz. */
const pairingState = (app: Peer) =>
  app
    .vault<string>(`JSON.stringify((({ phase, pairing }) => ({ phase, stage: pairing?.stage, role: pairing?.role, message: pairing?.message }))(app.getState()))`)
    .catch((error: Error) => `okunamadı: ${error.message}`);

/** Silinmemiş kayıtlar, parolasıyla (durumdaki liste yalnız özet: içerik revealRecords'la çözülür; masaustu.ts). */
type Row = { id: string; user: string; password: string; title?: string };
const rows = (app: Peer) =>
  revealedRecords<Row>(app, `(id, p) => ({ id, user: p.data.kullaniciAdi ?? '', password: p.data.parola ?? '', title: p.metadata.serviceName })`);

/** Koşudaki bütün cihazlar (ters yönle katılan bilgisayar dahil). */
const everyone = (): Peer[] => [mac, ...peers, ...(laptop ? [laptop] : [])];

async function lockVault(app: Peer): Promise<void> {
  await app.vault('app.lock()');
  await app.waitFor(`__uu.app().getState().phase === 'locked'`, 'kilitlenme');
}

/** Kilidi açar: test kipinde sistemin doğrulaması kendiliğinden onaylanır, simülatörde sorulmaz (iphone.ts). */
async function unlockVault(app: Peer): Promise<void> {
  if ((await app.vault<string>('app.getState().phase')) === 'locked') await app.vault('app.unlock()');
  await app.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kilidin açılması', 60_000);
}

/** Açılış bitince kasanın aşaması. */
const phaseAfterStart = (app: Peer) =>
  app.waitFor<string>(`(() => { const p = __uu.app().getState().phase; return p === 'loading' ? '' : p; })()`, 'açılış', 90_000);

/** Gelen kutusunda (kasa kilitliyken gelen, açılmamış mektuplar) şu cihazın bıraktıkları. */
const inboxFrom = (app: Peer, deviceId: string) =>
  app.vault<number>(`app.post.inbox().then((letters) => letters.filter((letter) => letter.from === ${JSON.stringify(deviceId)}).length)`);

/**
 * Hata iletisine: kasanın aşaması, ağ (başladı mı, yakında sayılan eşler, ağ sırlarındaki eş sayısı), verilen eşlere
 * bırakılmamış mektuplar ve gelen kutusundakileri bırakanlar. Cihaz kimliklerinin ilk 6 harfi (deneme kasası).
 */
const postState = (app: Peer, peerIds: string[]) =>
  app
    .vault<string>(
      `(async () => {
        const link = app.link;
        const short = (id) => String(id).slice(0, 6);
        const outbox = {};
        for (const id of ${JSON.stringify(peerIds)}) outbox[short(id)] = (await app.post.undelivered(id)).length;
        return JSON.stringify({
          asama: app.getState().phase,
          ag: link
            ? {
                basladi: link.started,
                yakinda: [...link.nearby.keys()].map(short),
                dusen: [...link.dropped.keys()].map(short),
                sirlar: link.secrets.peers.length,
                // Taramanın ham olayları (tapBrowse): + bulundu, - kayboldu; kaç sn önce
                tarama: (link.__uuTarama ?? []).slice(-6).map(([kind, at]) => kind + Math.round((Date.now() - at) / 1000) + 's'),
              }
            : null,
          giden: outbox,
          gelen: (await app.post.inbox()).map((letter) => short(letter.from)),
        });
      })()`,
    )
    .catch((error: Error) => `okunamadı: ${error.message}`);

/**
 * Ağın ham tarama olayları, kimlik tanınmadan önce (SyncCoordinator'ın onFound ve onLost'u örnekte sarılır; tarama
 * geri çağrısı onları her seferinde örnekten okur): taramanın hiç sonuç vermediği, eşin tanınmadığından ayrılsın.
 */
const tapBrowse = (app: Peer) =>
  app.vault<boolean>(`(() => {
    const link = app.link;
    if (!link || link.__uuTarama) return Boolean(link);
    link.__uuTarama = [];
    const found = link.onFound.bind(link);
    const lost = link.onLost.bind(link);
    link.onFound = (endpoint) => (link.__uuTarama.push(['+', Date.now()]), found(endpoint));
    link.onLost = (address) => (link.__uuTarama.push(['-', Date.now()]), lost(address));
    return true;
  })()`);

/** Uyku adımı: Mac'in uyuyup uyanmasını bekler (duvar saatinde 60 sn'den uzun boşluk); kaç sn uyuduğunu döner. */
async function waitForSleep(): Promise<number> {
  spawnSync('osascript', ['-e', 'display notification "Mac\'i şimdi uyut (Apple menüsü › Uyku), 3-5 dakika sonra uyandır." with title "Codeyzer Pass testi" sound name "Glass"']);
  console.log(`UYKU: Mac'i şimdi uyut (Apple menüsü › Uyku), 3-5 dakika sonra uyandır (en çok ${SLEEP_WAIT / 60_000} dk beklenir)`);
  const started = Date.now();
  let last = started;
  while (Date.now() - started < SLEEP_WAIT) {
    await sleep(1000);
    const now = Date.now();
    if (now - last > 60_000) return Math.round((now - last) / 1000);
    last = now;
  }
  throw new Error(`Mac ${SLEEP_WAIT / 60_000} dakikada uyutulmadı (uyku adımı)`);
}

/** Kilitli gönderen senaryosunda kapatılıp arka planda yeniden açılan cihaz. */
interface Restartable {
  name: string;
  /** Uygulamayı kapatır; profili (kasası) kalır. */
  close(): Promise<void>;
  /** Girişteki gibi gizli pencereyle açar (kasa kilitli); mac ya da peers yenisini gösterir. */
  reopen(): Promise<Peer>;
}

/** Bu Mac'teki uygulama: profili kalır (MAC_PROFILE), aynı profille yeniden açılır. */
const macRestart: Restartable = {
  name: 'mac',
  close: () => mac.stop(),
  reopen: async () => (mac = await startDesktop('mac', { keep: true })),
};

/** Uzak masaüstü: koşturucunun kapat ve ac betikleri (calistir.mjs); DevTools yeni bir SSH tüneliyle bağlanır. */
function remoteRestart(remote: Remote): Restartable {
  const { ssh, kapat, ac, port } = remote;
  if (!ssh || !kapat || !ac || !port) throw new Error(`${remote.ad}: yeniden açma betikleri yok (koşturucu eski)`);
  const index = () => peers.findIndex((peer) => peer.name === remote.ad);
  return {
    name: remote.ad,
    close: async () => {
      // Önce DevTools bağlantısı (yeniden açılmışsa tüneli de), sonra uygulama
      await peers[index()]?.stop().catch(() => undefined);
      const result = spawnSync('ssh', ['-o', 'BatchMode=yes', ssh, kapat], { encoding: 'utf8' });
      if (result.status !== 0) throw new Error(`${remote.ad}: uygulama kapatılamadı (çıkış ${result.status}): ${String(result.stderr).trim()}`);
      console.log(`${remote.ad} kapatıldı: ${String(result.stdout).trim().replaceAll('\n', '; ')}`);
    },
    reopen: async () => {
      const local = await freePort();
      const child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-L', `${local}:127.0.0.1:${port}`, ssh, ac], {
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`${remote.ad}: uygulama yeniden açılmadı`)), 60_000);
          child.stdout?.on('data', (data) => {
            if (!String(data).includes('hazir')) return;
            clearTimeout(timer);
            resolve();
          });
          child.once('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`${remote.ad}: uygulamanın oturumu kapandı (çıkış ${code})`));
          });
        });
        const app = await attachDesktop(`http://127.0.0.1:${local}`, remote.ad, { stop: async () => void child.kill() });
        peers[index()] = app;
        return app;
      } catch (error) {
        child.kill();
        throw error;
      }
    },
  };
}

/**
 * Kilitli gönderen (kullanıcının bildirdiği, 9 Aralık 2026: Mac'te eklenen parola, Mac kilitlendikten sonra girişte arka
 * planda açılan Windows'a Mac'in uygulaması elle açılana kadar gitmedi). Gönderen kaydı ekler ve kilitlenir; alıcılar o
 * sırada kapalıdır, sonra girişteki gibi gizli pencereyle açılır, kasaları kilitli. Değişiklik gönderen hiç açılmadan
 * alıcının gelen kutusuna girmeli (POSTA_VE_BULUT.md 3.8: kilitli ağ, birak ve getir; mektubu bırakan gelen kutusunda
 * yazılı), alıcının kilidi açılınca kasasında olmalı. Başka yol kalmasın diye öteki cihazlar senaryo boyunca kilitlidir:
 * kilitli cihaz mektubu açamaz, aktaramaz. Sonunda hepsinin kilidi açılır (başarısız olsa da: sonraki adımlar açık kasa
 * bekler).
 */
async function lockedChange(
  sender: Peer,
  receivers: Restartable[],
  record: { user: string; password: string; title: string },
  options: { sleep?: boolean } = {},
): Promise<void> {
  const others = everyone().filter((app) => app.name !== sender.name && !receivers.some((receiver) => receiver.name === app.name));
  // Önceki adım bir cihazı kilitli bırakmışsa açılamama sebebi burada çıksın (kayıp anahtar gibi)
  for (const app of everyone()) await unlockVault(app);
  const senderId = await deviceIdOf(sender);
  const receiverIds: string[] = [];
  for (const receiver of receivers) receiverIds.push(await deviceIdOf(everyone().find((app) => app.name === receiver.name)!));
  try {
    for (const app of others) await lockVault(app);
    for (const receiver of receivers) await receiver.close();
    await sender.vault(
      `app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(record.user)}, parola: ${JSON.stringify(record.password)} }, metadata: { serviceName: ${JSON.stringify(record.title)}, url: 'https://kilitli.ornek.com' } })`,
    );
    await lockVault(sender);
    if (options.sleep) {
      await tapBrowse(sender);
      const slept = await waitForSleep();
      console.log(`UYKU: Mac ${slept} sn uyudu, uyandı; alıcı ${AFTER_WAKE / 1000} sn sonra açılır. ${sender.name}: ${await postState(sender, receiverIds)}`);
      await sleep(AFTER_WAKE);
    }
    const reopened: Peer[] = [];
    for (const receiver of receivers) reopened.push(await receiver.reopen());
    const started = Date.now();
    const timeout = options.sleep ? SLEEP_SYNC_TIMEOUT : SYNC_TIMEOUT;
    for (const app of reopened) {
      expect(await phaseAfterStart(app), `${app.name}: arka planda açılınca kasa kilitli`).toBe('locked');
      let report = Date.now() + 60_000;
      while (!((await inboxFrom(app, senderId).catch(() => 0)) > 0)) {
        const state = async () => `${sender.name}: ${await postState(sender, receiverIds)}; ${app.name}: ${await postState(app, [senderId])}`;
        if (Date.now() - started > timeout) {
          throw new Error(`Beklenen olmadı (${Math.round(timeout / 1000)} sn): ${app.name}: kilitli ${sender.name}'in mektubu gelen kutusunda; ${await state()}`);
        }
        if (options.sleep && Date.now() > report) {
          console.log(`UYKU: ${Math.round((Date.now() - started) / 1000)} sn, mektup yok. ${await state()}`);
          report += 60_000;
        }
        await sleep(500);
      }
      console.log(`kilitli gönderen: ${sender.name}'in mektubu arka planda açılan ${app.name}'in gelen kutusunda, açılıştan ${Math.round((Date.now() - started) / 1000)} sn sonra`);
    }
    expect(await sender.vault<string>('app.getState().phase'), `${sender.name} kilitli kalır`).toBe('locked');
    for (const app of reopened) {
      await unlockVault(app);
      await waitFor(async () => (await rows(app)).some((row) => row.user === record.user && row.password === record.password), `${app.name}: kilidi açılınca kayıt kasada`, 30_000);
    }
    expect(await sender.vault<string>('app.getState().phase'), `${sender.name} hâlâ kilitli`).toBe('locked');
  } finally {
    for (const app of everyone()) await unlockVault(app).catch(() => undefined);
  }
}

describe.skipIf(JOINERS.length === 0)(`Cihazlar arası eşitleme (mac + ${JOINERS.join(', ')})`, () => {
  beforeAll(async () => {
    rmSync(userDataOf(MAC_PROFILE), { recursive: true, force: true });
    mac = await startDesktop('mac', { keep: true });
    await createVault(mac, 'Mac');
    await tapEngine(mac);
    for (const remote of REMOTES) peers.push(await attachDesktop(remote.devtools, remote.ad));
    if (IPHONE_APP) peers.push(await startIphone(IPHONE_APP, 'iph'));
  });

  afterEach(async (context) => {
    if (context.task.result?.state !== 'fail') return;
    for (const app of [mac, ...peers, laptop]) if (app) saveShot(`esitleme-hata-${app.name}`, await app.screenshot().catch(() => Buffer.alloc(0)));
  });

  afterAll(async () => {
    await laptop?.stop();
    for (const peer of peers) await peer.stop();
    await mac?.stop();
    rmSync(userDataOf(MAC_PROFILE), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  });

  it('uzak cihazlar Mac\'in kasasına katılır: güvenlik kodu iki tarafta aynı, Mac onaylar', async () => {
    for (const peer of peers) {
      await mac.vault('app.startInvite()');
      const qr = await mac.waitFor<string>(`__uu.app().getState().pairing?.qr`, 'davet');
      // Yeni açılan uygulama (Ubuntu makinesi yavaş) kurulum ekranına gelene kadar
      await peer.waitFor(`__uu.app().getState().phase === 'setup'`, 'kurulum aşaması', 60_000).catch(async (error: Error) => {
        throw new Error(`${error.message}; ${peer.name}: ${await pairingState(peer)}`);
      });
      // Katılma ekranı (kullanıcının "Diğer cihazımdan bağlan"ı); eşleşmenin alışverişleri dinlenir, iPhone'da selam bekletilir
      const shoot = peer.name === 'iph';
      if (shoot) await peer.run(`(location.hash = '#/baglan', true)`);
      await tapNetwork(peer, shoot);
      let outcome: string | undefined;
      const joined = peer
        .vault<string>(`app.joinWithCode(${JSON.stringify(peer.name)}, ${JSON.stringify(qr)}).then(() => 'katildi', (e) => 'hata: ' + e.message)`)
        .then((result) => (outcome = result));
      let macCode: string;
      try {
        if (shoot) {
          // QR sahibi bulundu, selam gitmedi: "aranıyor", kod yok (taahhütlü kod cevapla gelir, KARMA_MUHUR.md 3.14)
          await Promise.race([
            peer.waitFor(
              `(() => { const p = __uu.app().getState().pairing; return Boolean(p && p.role === 'joiner' && p.stage === 'searching' && !p.code && window.__uuTutuldu); })()`,
              'selamdan önce aranıyor',
              60_000,
            ),
            joined.then((result) => Promise.reject(new Error(`katılma selamdan önce bitti: ${result}`))),
          ]);
          expect(await holding(peer)).toBe(true);
          await peer.waitFor(`document.body.innerText.includes('aynı ağda aranıyor')`, 'aranıyor yazısı');
          expect(await peer.run<boolean>(`document.body.innerText.includes('Diğer cihazında da bu kodu görmelisin')`), 'cevaptan önce kod').toBe(false);
          saveShot(`esitleme-1-${peer.name}-a-araniyor`, await peer.screenshot());
          await releaseHold(peer);
          // Cevap geldi: kod var, QR sahibinin onayı bekleniyor
          await peer.waitFor(`(() => { const p = __uu.app().getState().pairing; return Boolean(p && p.role === 'joiner' && p.stage === 'waiting' && p.code); })()`, 'cevaptan sonra kod', 60_000);
          await peer.waitFor(`document.body.innerText.includes('Diğer cihazında da bu kodu görmelisin')`, 'kod yazısı');
          saveShot(`esitleme-1-${peer.name}-b-kod`, await peer.screenshot());
        }
        // Katılan taraf onaydan önce biterse (hata) beklenmez
        macCode = await Promise.race([
          mac.waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.stage === 'confirm' ? p.code : ''; })()`, `${peer.name} için onay`, 60_000),
          joined.then((result) => Promise.reject(new Error(`katılma onaydan önce bitti: ${result}`))),
        ]);
      } catch (error) {
        throw new Error(
          `${peer.name} katılamadı: ${(error as Error).message}; ${peer.name}: ${await pairingState(peer)} (sonuç: ${outcome ?? 'sürüyor'}); mac: ${await pairingState(mac)}`,
        );
      }
      const peerCode = await peer.waitFor<string>(`__uu.app().getState().pairing?.code ?? ''`, 'güvenlik kodu');
      expect(peerCode).toBe(macCode);
      await mac.vault('app.confirmPairing(true)');
      expect(await joined).toBe('katildi');
      await peer.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kasaya katılım', 60_000);
      await mac.vault('app.closePairing()');
      await untapNetwork(peer);
      await tapEngine(peer);
      saveShot(`esitleme-1-${peer.name}-katildi`, await peer.screenshot());
    }
    joinedAll = true;
  }, 90_000 * Math.max(1, peers.length || JOINERS.length));

  it('Mac\'te eklenen kayıt uzak cihazlara gelir', async (context) => {
    if (!joinedAll) context.skip();
    await mac.vault(`app.saveRecord({ data: { kullaniciAdi: 'esitleme@ornek.com', parola: 'Esit-1' }, metadata: { serviceName: 'Eşitleme', url: 'https://esitleme.ornek.com' } })`);
    for (const peer of peers) {
      await waitFor(async () => (await rows(peer)).some((row) => row.user === 'esitleme@ornek.com' && row.password === 'Esit-1'), `${peer.name}: kayıt geldi`, SYNC_TIMEOUT);
    }
  }, STEP_TIMEOUT);

  it('uzak cihazdaki düzenleme Mac\'e döner', async (context) => {
    if (!joinedAll) context.skip();
    const peer = peers[0]!;
    const id = (await rows(peer)).find((row) => row.user === 'esitleme@ornek.com')!.id;
    // Değişiklik kaydın tam içeriği üzerine uygulanır (RecordEdit): yalnız parola verilir
    await peer.vault(`app.saveRecord({ data: { parola: 'Esit-2' } }, ${JSON.stringify(id)})`);
    await waitFor(async () => (await rows(mac)).some((row) => row.id === id && row.password === 'Esit-2'), `mac: ${peer.name}'daki düzenleme geldi`, SYNC_TIMEOUT);
  }, STEP_TIMEOUT);

  it('Mac\'te silinen kayıt uzak cihazlardan da gider', async (context) => {
    if (!joinedAll) context.skip();
    const id = (await rows(mac)).find((row) => row.user === 'esitleme@ornek.com')!.id;
    await mac.vault(`app.deleteRecord(${JSON.stringify(id)})`);
    for (const peer of peers) {
      await waitFor(async () => !(await rows(peer)).some((row) => row.id === id), `${peer.name}: silme geldi`, SYNC_TIMEOUT);
    }
  }, STEP_TIMEOUT);

  /**
   * Kuantuma karşı (KARMA_MUHUR.md 3.14): Mac ile iPhone arasında her mektup karma mühürlü (kem = [ML-KEM-1024, 1568 bayt]) ve
   * ML-DSA imzalı (sg'de ML-DSA-87, şifreli imza 4655 bayt), iki yönde: katılmanın ilk turu (iPhone'un ağ alışverişleri: selam ve istekten sonrası) ve
   * sonraki eşitleme (iki tarafın mühürlediği, alıcısı diğeri olan mektup ve tur zarfları). Yalnız algoritma adları ve boyları
   * okunur.
   */
  it.runIf(Boolean(IPHONE_APP))('Mac ile iPhone arasındaki mektuplar iki yönde karma mühürlü ve ML-DSA imzalı', async (context) => {
    if (!joinedAll) context.skip();
    const phone = peers.find((peer) => peer.name === 'iph')!;
    // iPhone'un Mac'e mühürlediği mektup: iPhone'da değişiklik olmazsa yalnız katılırken (motor dinlenmeden önce) yazdığı
    // durum mektubu olurdu ve günlüğe girmezdi (20261210'dan beri "iPhone → Mac" boş kalıyordu); dinlenirken bir kayıt eklenir
    await phone.vault(`app.saveRecord({ data: { kullaniciAdi: 'yon@ornek.com', parola: 'Yon-1' }, metadata: { serviceName: 'iPhone yönü' } })`);
    await waitFor(async () => (await rows(mac)).some((row) => row.user === 'yon@ornek.com' && row.password === 'Yon-1'), 'mac: iPhone\'un kaydı geldi', SYNC_TIMEOUT);
    const [macId, phoneId] = [await deviceIdOf(mac), await deviceIdOf(phone)];
    const [macLog, phoneLog] = [await letterLog(mac), await letterLog(phone)];
    const quantum = (entry: LetterFields) =>
      entry.kem.length === 1 &&
      entry.kem[0].alg === KEM_CT.alg &&
      entry.kem[0].bytes === KEM_CT.bytes &&
      entry.sg.some((sg) => sg.alg === DSA_SG.alg && sg.bytes === DSA_SG.bytes);
    const toPhone = macLog.filter((entry) => entry.alici === phoneId);
    const toMac = phoneLog.filter((entry) => entry.alici === macId);
    const fromMac = phoneLog.filter((entry) => entry.gonderen === macId);
    const fromPhone = macLog.filter((entry) => entry.gonderen === phoneId);
    // Katılmanın ilk turu: istekten (1) sonra Mac'in cevapları, iPhone'un tur zarfları (selam ve istek QR'daki bilgiye mühürlü).
    // Dinleyici kaldırılmadan eşitleme başlamış olabilir: posta çerçevesi zarf değildir, sayılmaz
    const firstRoundIn = phoneLog.filter((entry) => entry.yol === 'ag-gelen' && entry.zarf && (entry.sira ?? 0) >= 1);
    const firstRoundOut = phoneLog.filter((entry) => entry.yol === 'ag-giden' && entry.zarf && (entry.sira ?? 0) >= 2);
    console.log(
      `mektuplar: Mac → iPhone ${describeLetters(toPhone)}; iPhone → Mac ${describeLetters(toMac)}; iPhone'un aldığı ${describeLetters(fromMac)}; Mac'in aldığı ${describeLetters(fromPhone)}; katılma (iPhone'un ağı) ${describeLetters(phoneLog.filter((entry) => entry.yol.startsWith('ag-')))}`,
    );
    expect(toPhone.length, 'Mac\'in iPhone\'a mühürlediği').toBeGreaterThan(0);
    expect(toMac.length, 'iPhone\'un Mac\'e mühürlediği').toBeGreaterThan(0);
    expect(toPhone.filter((entry) => !quantum(entry)), 'Mac → iPhone: kem ve sg').toEqual([]);
    expect(toMac.filter((entry) => !quantum(entry)), 'iPhone → Mac: kem ve sg').toEqual([]);
    expect(fromMac.filter((entry) => !quantum(entry)), 'iPhone\'un aldığı mektuplar').toEqual([]);
    expect(fromPhone.filter((entry) => !quantum(entry)), 'Mac\'in aldığı mektuplar').toEqual([]);
    expect(firstRoundIn.length, 'ilk turda Mac\'ten gelen').toBeGreaterThan(0);
    expect(firstRoundOut.length, 'ilk turda iPhone\'dan giden').toBeGreaterThan(0);
    expect([...firstRoundIn, ...firstRoundOut].filter((entry) => !quantum(entry)), 'ilk tur: kem ve sg').toEqual([]);
  });

  /**
   * Ters yön (AGENTS.md 1.5, mimari 8.1): kamerası kullanılmayan yeni bilgisayar QR gösterir ("Diğer cihazımdan bağlan",
   * joinShowingCode), kasası açık telefon okutur (addDeviceFromCode; QR'ın değeri kamera yerine verilir). Güvenlik kodu
   * taahhütlüdür (KARMA_MUHUR.md 3.14 › Eşleştirme): telefon kodu yeni bilgisayarın açmasından (pair-reveal) sonra
   * gösterir, bilgisayar alındıdan sonra sorar; bilgisayar onaylayınca istek gider, telefon da onay ister.
   */
  it.runIf(Boolean(IPHONE_APP))('ters yön: yeni bilgisayar QR gösterir, iPhone okutur; kod iki tarafta aynı, önce bilgisayar sonra telefon onaylar, kayıtlar gelir', async (context) => {
    if (!joinedAll) context.skip();
    const phone = peers.find((peer) => peer.name === 'iph')!;
    // Kasada bir kayıt: yeni bilgisayara eşleşmenin ilk turunda gelmeli
    await mac.vault(`app.saveRecord({ data: { kullaniciAdi: 'ters@ornek.com', parola: 'Ters-1' }, metadata: { serviceName: 'Ters yön', url: 'https://ters.ornek.com' } })`);
    await waitFor(async () => (await rows(phone)).some((row) => row.user === 'ters@ornek.com' && row.password === 'Ters-1'), `${phone.name}: kayıt geldi`, SYNC_TIMEOUT);

    laptop = await startDesktop('mac2');
    const computer = laptop;
    await computer.waitFor(`__uu.app().getState().phase === 'setup'`, 'kurulum aşaması', 60_000);
    let outcome: string | undefined;
    const joined = computer
      .vault<string>(`app.joinShowingCode('Yeni Mac').then(() => 'katildi', (e) => 'hata: ' + e.message)`)
      .then((result) => (outcome = result));
    const failed = joined.then((result) => Promise.reject(new Error(`katılma onaydan önce bitti: ${result}`)));
    failed.catch(() => undefined);
    const explain = async (error: Error) =>
      new Error(`${error.message}; ${computer.name}: ${await pairingState(computer)} (sonuç: ${outcome ?? 'sürüyor'}); ${phone.name}: ${await pairingState(phone)}`);
    try {
      const qr = await Promise.race([
        computer.waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.role === 'joiner' && p.stage === 'showing' ? p.qr : ''; })()`, 'gösterilen QR'),
        failed,
      ]);
      saveShot('esitleme-ters-1-qr', await computer.screenshot());
      // Okuyan taraf telefon: QR'ın değeri kamera yerine verilir; kimlik simülatörde sorulmaz (iphone.ts)
      await phone.vault(`app.addDeviceFromCode(${JSON.stringify(qr)}).then(() => true)`);
      const started = Date.now();
      const seen: Record<string, number> = {};
      const phoneCode = phone
        .waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.role === 'inviter' && p.code ? p.code : ''; })()`, 'güvenlik kodu (okutan)', 60_000)
        .then((code) => ((seen[phone.name] = Date.now() - started), code));
      const computerCode = await Promise.race([
        computer.waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.role === 'joiner' && p.stage === 'confirm' ? p.code : ''; })()`, 'güvenlik kodu (onay)', 60_000),
        failed,
      ]);
      seen[computer.name] = Date.now() - started;
      // Bilgisayar ancak telefonun alındısından sonra sorar: telefonda kod o an çoktan görünür, telefon henüz onay istemez
      const phoneNow = await phone.vault<{ stage?: string; code?: string }>(`(({ pairing: p }) => ({ stage: p?.stage, code: p?.code }))(app.getState())`);
      expect(phoneNow.code, 'bilgisayar sorduğunda telefondaki kod').toBe(computerCode);
      expect(phoneNow.stage, 'bilgisayar onaylamadan telefon onay istemez').toBe('scanned');
      expect(await phoneCode).toBe(computerCode);
      // Süreler yoklamanın gecikmesini de taşır (simülatörün denetçisi yavaş): sırayı yukarıdaki iki denetim kanıtlar
      console.log(
        `ters yön: güvenlik kodu ${computerCode}; ${phone.name}'da ${seen[phone.name]} ms, ${computer.name}'de ${seen[computer.name]} ms sonra görüldü (QR okutulduktan sonra); ${computer.name} sorduğunda ${phone.name}'da kod vardı, aşama ${phoneNow.stage}`,
      );
      // Telefonun bu aşaması (scanned) cihaz ekleme ekranında görünür; test o ekranı açmadan okutur, kod durumdan okunur
      saveShot('esitleme-ters-2-bilgisayar-kod', await computer.screenshot());

      await computer.vault('app.confirmPairing(true)');
      const confirmCode = await Promise.race([
        phone.waitFor<string>(`(() => { const p = __uu.app().getState().pairing; return p && p.role === 'inviter' && p.stage === 'confirm' ? p.code : ''; })()`, 'yeni bilgisayarın isteği', 60_000),
        failed,
      ]);
      expect(confirmCode).toBe(computerCode);
      saveShot('esitleme-ters-3-telefon-onay', await phone.screenshot());
      await phone.vault('app.confirmPairing(true)');
    } catch (error) {
      throw await explain(error as Error);
    }
    expect(await joined).toBe('katildi');
    await computer.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kasaya katılım', 60_000);
    await phone.vault('app.closePairing()');
    await waitFor(async () => (await rows(computer)).some((row) => row.user === 'ters@ornek.com' && row.password === 'Ters-1'), `${computer.name}: kasanın kayıtları`, SYNC_TIMEOUT);
    saveShot('esitleme-ters-4-katildi', await computer.screenshot());
    joinedReverse = true;
  }, 240_000);

  it.runIf(Boolean(IPHONE_APP))('ters yönle katılan bilgisayara Mac\'te eklenen kayıt da gelir', async (context) => {
    if (!joinedReverse) context.skip();
    await mac.vault(`app.saveRecord({ data: { kullaniciAdi: 'ters2@ornek.com', parola: 'Ters-2' }, metadata: { serviceName: 'Ters yön 2', url: 'https://ters2.ornek.com' } })`);
    await waitFor(async () => (await rows(laptop!)).some((row) => row.user === 'ters2@ornek.com' && row.password === 'Ters-2'), `${laptop!.name}: Mac'teki yeni kayıt`, SYNC_TIMEOUT);
  }, STEP_TIMEOUT);

  /**
   * Kilitli gönderen, iki yönde (lockedChange): Mac'te eklenen kayıt, kilitli Mac'ten arka planda açılan uzak masaüstlerine;
   * uzak masaüstünde eklenen kayıt, o kilitliyken arka planda açılan Mac'e. iPhone ve ters yönle katılan bilgisayar varsa
   * senaryo boyunca kilitli. Anahtar çelişkisinden önce: o adım kasayı bozar.
   */
  it.runIf(REMOTES.length > 0)('kilitli Mac\'in değişikliği arka planda açılan uzak masaüstüne Mac açılmadan gelir', async (context) => {
    if (!joinedAll) context.skip();
    await lockedChange(mac, REMOTES.map(remoteRestart), { user: 'kilitli-mac@ornek.com', password: 'Kilitli-1', title: 'Kilitli Mac' }, { sleep: SLEEP_STEP });
  }, SLEEP_STEP ? 45 * 60_000 : 300_000);

  it.runIf(REMOTES.length > 0)('kilitli uzak masaüstünün değişikliği arka planda açılan Mac\'e o açılmadan gelir', async (context) => {
    if (!joinedAll) context.skip();
    const sender = peers.find((peer) => peer.name === REMOTES[0]!.ad)!;
    await lockedChange(sender, [macRestart], { user: 'kilitli-uzak@ornek.com', password: 'Kilitli-2', title: 'Kilitli uzak' });
    // Mac yeniden açıldı: mektup dinleyicisi yeni motora
    await tapEngine(mac);
  }, 300_000);

  /**
   * Anahtar çelişkisi (KARMA_MUHUR.md 3.14 › Düşürmeye karşı kurallar, Gösterge; tehdit modelinde (6) ele geçmiş eşleşmiş
   * cihaz): Mac, ters yönle katılan bilgisayara başka bir ML-DSA anahtarıyla kefil olur. Gerçek bir işlem: Mac'in kendi
   * motoru imzalar (pairWith; klasik ve ML-DSA imzası geçerli), "Şimdi eşitle"yle iPhone'a gider. iPhone'da sabitleme
   * değişmez, bilgisayarın satırında ve ayrıntısında not çıkar, ekran görüntüsüyle denetlenir (TEST_STRATEJISI.md 9.3). Not iPhone'da görülür: bu Mac'teki iki masaüstü birbirine aynı ağdan
   * ulaşamaz, aralarındaki mektup iPhone'un aktarmasını (sonraki tık) bekler. Son adım: kasayı bozar.
   */
  it.runIf(Boolean(IPHONE_APP))('anahtar çelişkisi: başka anahtarla kefalet sabitlemeyi ezmez, iPhone\'un Cihazlar ekranında not çıkar', async (context) => {
    if (!joinedReverse) context.skip();
    const phone = peers.find((peer) => peer.name === 'iph')!;
    const target = await deviceIdOf(laptop!);
    // Anahtarlar sayfada karşılaştırılır: değerleri teste, günlüğe ve hata iletisine girmez
    const keyOf = `app.session.engine.registry.getDevice(${JSON.stringify(target)})?.algKeys?.find((k) => k.alg === 'ML-DSA-87')?.key`;
    expect(await phone.vault<boolean>(`(window.__uuSabit = ${keyOf}, typeof window.__uuSabit === 'string')`), 'bilgisayarın sabit ML-DSA anahtarı').toBe(true);
    const pinnedOnPhone = () => phone.vault<boolean>(`${keyOf} === window.__uuSabit`);
    const opId = await mac.vault<string>(`(async () => {
      const { identity, engine } = app.session;
      const info = engine.registry.getDevice(${JSON.stringify(target)});
      const other = await identity.withSignature('ML-DSA-87', crypto.getRandomValues(new Uint8Array(32)));
      const algKeys = (info.algKeys || []).map((k) => (k.alg === 'ML-DSA-87' ? { alg: k.alg, key: other.publicKeyOf('ML-DSA-87') } : k));
      const op = await engine.pairWith({ ...info, algKeys });
      // Uygulamanın kendi liste değişiklikleri gibi hemen eşitlenir (motor doğrudan çağrıldı: coordinator.changed yok)
      await app.syncNow();
      return op.opId;
    })()`);
    const conflictOf = (app: Peer) =>
      app.vault<string[] | null>(`app.getState().devices.find((d) => d.info.deviceId === ${JSON.stringify(target)})?.keyConflict?.reportedBy ?? null`);
    const reporters = await waitFor(() => conflictOf(phone), `${phone.name}: çelişki`, SYNC_TIMEOUT).catch(async (error: Error) => {
      const view = await phone.vault<string>(`JSON.stringify({ islem: app.session.engine.registry.hasOp(${JSON.stringify(opId)}), celiskiler: app.session.engine.registry.keyConflicts().length })`);
      throw new Error(`${error.message}; ${phone.name}: ${view}`);
    });
    expect(reporters).toEqual(['Mac']);
    expect(await pinnedOnPhone(), 'iPhone\'da sabitleme değişmez').toBe(true);
    // Bildirenin görünümü kendi işlemini izler: cihazın kendi eşleşme işlemi önce sabitler (DeviceRegistry.assessSignatures), bilgisayarın
    // kendi duyurusu ve iPhone'un kefaleti orada çelişki olarak görünür
    expect([...((await conflictOf(mac)) ?? [])].sort(), 'Mac\'in görünümü').toEqual(['Yeni Mac', 'iph']);
    await phone.run(`(location.hash = '#/cihazlar', true)`);
    await phone.waitFor(`document.body.innerText.includes('Bu cihaz için başka bir anahtar bildirildi')`, 'çelişki notu (liste)');
    saveShot('esitleme-celiski-1-liste', await phone.screenshot());
    await phone.run(`__uu.click('Yeni Mac')`);
    await phone.waitFor(`[...document.querySelectorAll('[role=dialog]')].some((e) => e.innerText.includes('farklı bildirdi'))`, 'çelişki notu (ayrıntı)');
    saveShot('esitleme-celiski-2-ayrinti', await phone.screenshot());
    // Eşitleme sürer: Mac'te eklenen kayıt iPhone'a gelir
    await mac.vault(`app.saveRecord({ data: { kullaniciAdi: 'celiski@ornek.com', parola: 'Celiski-1' }, metadata: { serviceName: 'Çelişki', url: 'https://celiski.ornek.com' } })`);
    await waitFor(async () => (await rows(phone)).some((row) => row.user === 'celiski@ornek.com' && row.password === 'Celiski-1'), `${phone.name}: çelişkiden sonraki kayıt`, SYNC_TIMEOUT);
  }, STEP_TIMEOUT * 2);
});
