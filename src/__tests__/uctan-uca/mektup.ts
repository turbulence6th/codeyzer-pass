import type { Peer } from './masaustu';

/**
 * Mektuplardaki kuantum alanları, uçtan uca (KARMA_MUHUR.md 3.14; TEST_STRATEJISI.md 9.6): test sayfasından var olan
 * nesneler sarılır, ürüne kanca eklenmez. Kasası açık cihazda eşitleme motorunun mühürleyen ve açan yöntemleri
 * (`seal`, `sealUpdate`, `sealStatus`, `receive`, `receiveLetter`), katılan cihazda eşleşme bitene kadar ağ katmanının
 * `exchange`'i. Zarftan yalnız `kct`'nin ve `sg`'nin varlığı ve bayt boyu yazılır: içerik, anahtar ve imza sayfadan
 * çıkmaz, günlüğe girmez. Mühürleyen yöntemlerde alıcının cihaz kimliği de tutulur (yön denetimi için; yazdırılmaz).
 */
export interface LetterFields {
  /** tur (etkileşimli tur), mektup (güncelleme mektubu), durum; gelen-tur, gelen-mektup; ag-giden, ag-gelen (eşleşme). */
  yol: string;
  /** Mühürleyen yöntemde alıcı, açan mektupta gönderen (cihaz kimliği). */
  alici?: string;
  gonderen?: string;
  /** ag-giden ve ag-gelen: eşleşmedeki kaçıncı alışveriş (0: selam). */
  sira?: number;
  /** Zarf mı (posta çerçevesi ya da cevapsızlık değil). */
  zarf: boolean;
  /** Alanın bayt boyu (base64url'den); yoksa 0. */
  kct: number;
  sg: number;
}

/** ML-KEM-1024 şifreli metni (kem.ts › KEM_CIPHERTEXT_BYTES). */
export const KCT_BYTES = 1568;
/** Şifreli ML-DSA-87 imzası: 12 bayt IV, 4627 bayt imza (dsa.ts › DSA_SIGNATURE_BYTES), 16 bayt GCM etiketi. */
export const SG_BYTES = 12 + 4627 + 16;

/** Sayfada: zarfın iki alanının boyu (içerik okunmaz). */
const FIELDS = `(e) => ({
  zarf: Boolean(e && typeof e.epk === 'string'),
  kct: e && typeof e.kct === 'string' ? Math.floor((e.kct.length * 3) / 4) : 0,
  sg: e && typeof e.sg === 'string' ? Math.floor((e.sg.length * 3) / 4) : 0,
})`;

/**
 * Kasası açık cihazın eşitleme motorunu dinler (bir kez; kasa açık kaldıkça motor aynıdır). Sarmalayıcı sonucu ve hatayı
 * olduğu gibi geçirir.
 */
export async function tapEngine(peer: Pick<Peer, 'run'>): Promise<void> {
  await peer.run<boolean>(`(() => {
    const log = (window.__uuMektup = window.__uuMektup || []);
    const fields = ${FIELDS};
    const engine = __uu.app().session && __uu.app().session.engine;
    if (!engine) throw new Error('Kasa açık değil: motor yok');
    if (engine.__uuDinleniyor) return true;
    engine.__uuDinleniyor = true;
    const wrap = (name, before, after) => {
      const original = engine[name];
      engine[name] = function (...args) {
        try { if (before) before(args); } catch {}
        return Promise.resolve(original.apply(this, args)).then((value) => {
          try { if (after) after(args, value); } catch {}
          return value;
        });
      };
    };
    wrap('seal', null, ([peer], envelope) => log.push({ yol: 'tur', alici: peer.deviceId, ...fields(envelope) }));
    wrap('sealUpdate', null, ([peerId], envelope) => log.push({ yol: 'mektup', alici: peerId, ...fields(envelope) }));
    wrap('sealStatus', null, ([peerId], envelope) => log.push({ yol: 'durum', alici: peerId, ...fields(envelope) }));
    wrap('receive', ([envelope]) => log.push({ yol: 'gelen-tur', ...fields(envelope) }));
    wrap('receiveLetter', null, ([envelope], result) => log.push({ yol: 'gelen-mektup', gonderen: result.sender, ...fields(envelope) }));
    return true;
  })()`);
}

/**
 * Katılan cihazda eşleşmenin alışverişlerini dinler (kurulum aşamasında motor henüz yok): giden zarf ve cevabı. hold: ilk
 * alışveriş (selam) test bırakana kadar bekletilir (releaseHold); QR sahibinin cevabı gelmeden önceki ekran görüntüsü için.
 * Katılma bitince untapNetwork ağ katmanını eski haline getirir.
 */
export async function tapNetwork(peer: Pick<Peer, 'run'>, hold: boolean): Promise<void> {
  await peer.run<boolean>(`(() => {
    const log = (window.__uuMektup = window.__uuMektup || []);
    const fields = ${FIELDS};
    const network = __uu.app().platform.network;
    if (window.__uuAgEski) return true;
    const original = network.exchange;
    window.__uuAgEski = original;
    let next = 0;
    let held = ${hold};
    window.__uuTutuldu = false;
    network.exchange = async function (endpoint, message) {
      const sira = next++;
      log.push({ yol: 'ag-giden', sira, ...fields(message) });
      if (held) {
        held = false;
        window.__uuTutuldu = true;
        await new Promise((resolve) => { window.__uuBirak = resolve; });
      }
      const reply = await original.call(this, endpoint, message);
      log.push({ yol: 'ag-gelen', sira, ...fields(reply) });
      return reply;
    };
    return true;
  })()`);
}

/** İlk alışveriş bekletiliyor mu (selam gönderilmek üzere, cevap yok). */
export const holding = (peer: Pick<Peer, 'run'>) => peer.run<boolean>(`window.__uuTutuldu === true && typeof window.__uuBirak === 'function'`);

export const releaseHold = (peer: Pick<Peer, 'run'>) => peer.run<boolean>(`(() => { const release = window.__uuBirak; window.__uuBirak = undefined; if (release) release(); return Boolean(release); })()`);

export const untapNetwork = (peer: Pick<Peer, 'run'>) =>
  peer.run<boolean>(`(() => { const network = __uu.app().platform.network; if (window.__uuAgEski) { network.exchange = window.__uuAgEski; window.__uuAgEski = undefined; } return true; })()`);

export const letterLog = (peer: Pick<Peer, 'run'>) => peer.run<LetterFields[]>(`(window.__uuMektup || []).slice()`);

export const deviceIdOf = (peer: Pick<Peer, 'run'>) => peer.run<string>(`__uu.app().session.engine.deviceId`);

/** Günlüğe yazılacak özet: yol ve alanların boyu, kaç kez (kimlik yok). */
export function describeLetters(entries: readonly LetterFields[]): string {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = `${entry.yol}${entry.sira === undefined ? '' : `#${entry.sira}`} kct=${entry.kct} sg=${entry.sg}${entry.zarf ? '' : ' (zarf değil)'}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => `${key} ×${count}`).join('; ');
}
