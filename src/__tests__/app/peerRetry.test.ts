// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_RETRIES, PeerRetries, RETRY_STEPS_MS, WAITING_RETRY_MS } from '../../app/peerRetry';

const bos = new Set<string>();

/** Eş hep ulaşılamaz: her saniye bakılır, zamanı gelince denenir ve yine düşer; denemelerin anları (saniye). */
function denemeler(bekleyen: boolean, sure = 15 * 60): number[] {
  const retries = new PeerRetries();
  const waiting = bekleyen ? new Set(['tablet']) : bos;
  retries.failed('tablet', 0);
  const anlar: number[] = [];
  for (let saniye = 1; saniye <= sure; saniye++) {
    if (retries.due(['tablet'], saniye * 1_000, waiting).includes('tablet')) {
      anlar.push(saniye);
      retries.failed('tablet', saniye * 1_000);
    }
  }
  return anlar;
}

describe('PeerRetries - düşen eşi yeniden deneme', () => {
  it('aralık her başarısız denemede uzamalı: 30 sn, 1, 2, sonra 5 dakika', () => {
    expect(RETRY_STEPS_MS).toEqual([30_000, 60_000, 120_000, 300_000]);
    expect(denemeler(false)).toEqual([30, 90, 210, 510, 810]);
  });

  it('bekleyen mektubu olan eş daha sık denenmeli (en çok dakikada bir)', () => {
    expect(WAITING_RETRY_MS).toBe(60_000);
    expect(denemeler(true)).toEqual([30, 90, 150, 210, 270]);
  });

  it('denemeler sınırlı olmalı: gerçekten giden eş durmadan trafik yapmamalı', () => {
    expect(MAX_RETRIES).toBe(5);
    expect(denemeler(true, 24 * 60 * 60)).toHaveLength(MAX_RETRIES);
    expect(denemeler(false, 24 * 60 * 60)).toHaveLength(MAX_RETRIES);
  });

  it('zamanı gelmeden denenmemeli', () => {
    const retries = new PeerRetries();
    retries.failed('tablet', 1_000);

    expect(retries.due(['tablet'], 30_999, bos)).toEqual([]);
    expect(retries.due(['tablet'], 31_000, bos)).toEqual(['tablet']);
  });

  it('yalnız verilen adaylar denenmeli (ör. bu keşif döneminde düşenler)', () => {
    const retries = new PeerRetries();
    retries.failed('tablet', 0);
    retries.failed('mac', 0);

    expect(retries.due(['mac'], 60_000, bos)).toEqual(['mac']);
  });

  it('kaydı olmayan aday hemen denenmeli', () => {
    expect(new PeerRetries().due(['tablet'], 0, bos)).toEqual(['tablet']);
  });

  it('eş yeniden duyulunca ya da ulaşılınca sayaç sıfırlanmalı', () => {
    const retries = new PeerRetries();
    for (let deneme = 0; deneme <= MAX_RETRIES; deneme++) retries.failed('tablet', 0);
    expect(retries.due(['tablet'], 60 * 60_000, bos)).toEqual([]);

    retries.forget('tablet');
    retries.failed('tablet', 60 * 60_000);

    expect(retries.due(['tablet'], 60 * 60_000 + 30_000, bos)).toEqual(['tablet']);
  });

  it('keşif dönemi değişince bütün sayaçlar sıfırlanmalı', () => {
    const retries = new PeerRetries();
    for (let deneme = 0; deneme <= MAX_RETRIES; deneme++) retries.failed('tablet', 0);

    retries.clear();

    expect(retries.due(['tablet'], 0, bos)).toEqual(['tablet']);
  });
});
