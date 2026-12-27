// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AWAY_REQUEST, openPostRequest, probeKind, sealPostRequest } from '../../core/post';
import type { PostRequest } from '../../core/post';
import { testVerisi } from '../testVerisi';

/**
 * Ayrılıyorum bildirimi (POSTA_VE_BULUT.md 3.8 › Kart; 27 Aralık 2026): telefon arka plana geçince ve yerel arka plan işi
 * eşlerle konuşmayı bitirince yakındaki eşlere mektupsuz, kısa özetsiz `birak` isteği `away: true`yla gider. İsteğin kendisi
 * ve eşin onu nasıl ayırdığı ortak örneklerde (test-verileri/posta/ayriliyorum.json): Android (PostaTest.kt) ve iPhone
 * (PostaTests.swift) aynı isteği kurar.
 */
interface Ornekler {
  istek: Record<string, unknown>;
  ornekler: Array<{ ad: string; istek: Record<string, unknown>; tur: 'ayriliyor' | 'yoklama' | 'konusma' }>;
}
const veri = testVerisi<Ornekler>('posta/ayriliyorum.json');
const anahtar = new Uint8Array(32).fill(7);
const gonderen = 'AAAAAAAAAAAAAAAAAAAAAA';
const alici = 'BBBBBBBBBBBBBBBBBBBBBB';

/** İsteği gönderen gibi mühürler, alıcı gibi açar: tür açılan istekten ayrılır. */
async function kablodan(istek: Record<string, unknown>): Promise<PostRequest> {
  const { frame } = await sealPostRequest(anahtar, gonderen, istek as unknown as PostRequest);
  return (await openPostRequest([{ peerId: gonderen, key: anahtar }], alici, JSON.parse(JSON.stringify(frame)))).request;
}

describe('Ayrılıyorum bildirimi: ortak örnekler', () => {
  it('uygulamanın kurduğu istek örnektekinin aynısı', () => {
    expect(AWAY_REQUEST).toEqual(veri.istek);
  });

  for (const ornek of veri.ornekler) {
    it(`açılan istek ayrılır: ${ornek.ad} → ${ornek.tur}`, async () => {
      const tur = probeKind(await kablodan(ornek.istek));
      expect(tur ?? 'konusma').toBe(ornek.tur === 'ayriliyor' ? 'away' : ornek.tur === 'yoklama' ? 'probe' : 'konusma');
    });
  }

  it('mektuplu bırakma ayrılıyorum da yoklama da sayılmaz', () => {
    const mektup = { v: 1, epk: 'x', sid: 'y', ct: 'z' } as unknown as Extract<PostRequest, { type: 'birak' }>['letters'][number];
    expect(probeKind({ type: 'birak', letters: [mektup], away: true })).toBeUndefined();
  });
});
