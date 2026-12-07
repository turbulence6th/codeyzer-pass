// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startIphone } from './iphone';
import { attachDesktop, createVault, type DesktopApp, type Peer, revealedRecords, startDesktop } from './masaustu';
import { deviceIdOf, describeLetters, DSA_SG, holding, KEM_CT, type LetterFields, letterLog, releaseHold, tapEngine, tapNetwork, untapNetwork } from './mektup';
import { saveShot, waitFor } from './ortam';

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
 * TEST_STRATEJISI.md 9.6.
 */
const REMOTES = JSON.parse(process.env.UCTAN_UCA_UZAK ?? '[]') as Array<{ ad: string; devtools: string }>;
const IPHONE_APP = process.env.UCTAN_UCA_IPHONE;
const JOINERS = [...REMOTES.map((remote) => remote.ad), ...(IPHONE_APP ? ['iph'] : [])];
const SYNC_TIMEOUT = 90_000;
/** Eşitleme adımının süresi: beklemeden uzun (bekleme dolunca hangi cihazda kaldığı yazılsın). */
const STEP_TIMEOUT = SYNC_TIMEOUT + 30_000;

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

describe.skipIf(JOINERS.length === 0)(`Cihazlar arası eşitleme (mac + ${JOINERS.join(', ')})`, () => {
  beforeAll(async () => {
    mac = await startDesktop('mac');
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
