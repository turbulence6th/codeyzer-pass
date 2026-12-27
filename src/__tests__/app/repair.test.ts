// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { repairCandidates, REPAIR_MAX_RECORDS, REPAIR_SETTLE_MS } from '../../app/repair';
import type { RepairInput } from '../../app/repair';

const hlc = (wall: number, node: string) => `${String(wall).padStart(15, '0')}:000000:${node}`;
const bos = { records: new Map<string, string>(), ops: new Set<string>() };
const girdi = (fark: Partial<RepairInput> = {}): RepairInput => ({ peerId: 'c', versions: [], ops: [], queued: bos, ...fark });

describe('onarımın adayları (Z1)', () => {
  it('eşin sırasından sonra gelenler; eşin yazdığı, eşten gelen ve giden kutusunda bekleyen hariç', () => {
    const versions = [
      { id: 'eski', hlc: hlc(100, 'a'), n: 3 },
      { id: 'yeni', hlc: hlc(200, 'a'), n: 6 },
      { id: 'cnin', hlc: hlc(210, 'c'), n: 7 },
      { id: 'cden', hlc: hlc(220, 'd'), n: 8, src: 'c' },
      { id: 'kutuda', hlc: hlc(230, 'b'), n: 9 },
    ];
    const queued = { records: new Map([['kutuda', hlc(230, 'b')]]), ops: new Set<string>() };
    expect(repairCandidates(girdi({ seq: 5, versions, queued })).records).toEqual(['yeni']);
    // Giden kutusundaki daha eski sürüm yenisini kapsamaz
    const eskiKutuda = { records: new Map([['kutuda', hlc(100, 'b')]]), ops: new Set<string>() };
    expect(repairCandidates(girdi({ seq: 5, versions, queued: eskiKutuda })).records).toEqual(['yeni', 'kutuda']);
  });

  it('sıra yoksa damga sınırı; o da yoksa eşin olmayan her şey', () => {
    const versions = [
      { id: 'x', hlc: hlc(100, 'a'), n: 0 },
      { id: 'y', hlc: hlc(300, 'a'), n: 0 },
    ];
    expect(repairCandidates(girdi({ through: hlc(200, 'z'), versions })).records).toEqual(['y']);
    expect(repairCandidates(girdi({ versions })).records).toEqual(['x', 'y']);
  });

  it('bulutta: yazanın mektubu eşin kutusunda bekliyorsa onun sürümleri yollanmaz (çift gönderim yok)', () => {
    const versions = [
      { id: 'anin', hlc: hlc(200, 'a'), n: 6 },
      { id: 'dnin', hlc: hlc(210, 'd'), n: 7 },
    ];
    expect(repairCandidates(girdi({ seq: 5, versions, waiting: (writer) => writer === 'a' })).records).toEqual(['dnin']);
  });

  it('eşin bütün listesi varsa tam fark', () => {
    const versions = [
      { id: 'var', hlc: hlc(200, 'a'), n: 1 },
      { id: 'eski', hlc: hlc(300, 'a'), n: 1 },
      { id: 'yok', hlc: hlc(100, 'a'), n: 1 },
    ];
    const exact = { records: new Map([['var', hlc(200, 'a')], ['eski', hlc(250, 'a')]]), ops: new Set(['op1']) };
    expect(repairCandidates(girdi({ seq: 50, versions, exact })).records).toEqual(['eski', 'yok']);
    const ops = [{ opId: 'op1', actor: 'a', n: 1 }, { opId: 'op2', actor: 'a', n: 1 }];
    expect(repairCandidates(girdi({ seq: 50, ops, exact })).ops).toEqual(['op2']);
  });

  it('cihaz listesi işlemleri de onarılır; sırası bilinmeyen (önceki sürümde gelen) işlem sırası olan eşe yeniden gitmez', () => {
    const ops = [
      { opId: 'ekle', actor: 'a', n: 6 },
      { opId: 'cnin', actor: 'c', n: 7 },
      { opId: 'cden', actor: 'd', n: 8, src: 'c' },
      { opId: 'eski', actor: 'a', n: 2 },
      { opId: 'sirasiz', actor: 'a' },
      { opId: 'kutuda', actor: 'a', n: 9 },
    ];
    const queued = { records: new Map<string, string>(), ops: new Set(['kutuda']) };
    expect(repairCandidates(girdi({ seq: 5, ops, queued })).ops).toEqual(['ekle']);
    expect(repairCandidates(girdi({ ops, queued })).ops).toEqual(['ekle', 'eski', 'sirasiz']);
  });

  it('yeni değişiklik beklenir (yazanın mektubu yolda olabilir; E3): bekletilen varsa settling; bütün listeyle beklenmez', () => {
    const now = 10 * REPAIR_SETTLE_MS;
    const versions = [
      { id: 'eski', hlc: hlc(now - REPAIR_SETTLE_MS - 1, 'a'), n: 6 },
      { id: 'yeni', hlc: hlc(now - 1_000, 'a'), n: 7 },
    ];
    const ops = [
      { opId: 'eski-islem', actor: 'a', n: 6, hlc: hlc(now - REPAIR_SETTLE_MS - 1, 'a') },
      { opId: 'yeni-islem', actor: 'a', n: 7, hlc: hlc(now - 1_000, 'a') },
    ];
    expect(repairCandidates(girdi({ seq: 5, versions, ops, now }))).toEqual({ records: ['eski'], ops: ['eski-islem'], settling: true, settleUntil: now - 1_000 + REPAIR_SETTLE_MS });
    // Gelecek tarihli damga (saati ileri cihaz): bekleme onunla dolar (koordinatör yeniden denemeyi en geç bir saate sınırlar)
    const ileride = [{ id: 'ileride', hlc: hlc(now + 3 * 60 * 60_000, 'a'), n: 8 }];
    expect(repairCandidates(girdi({ seq: 5, versions: ileride, now })).settleUntil).toBe(now + 3 * 60 * 60_000 + REPAIR_SETTLE_MS);
    expect(repairCandidates(girdi({ seq: 5, versions: versions.slice(0, 1), ops: ops.slice(0, 1), now })).settling).toBe(false);
    // Eşte olan yeni sürüm bekletilmiş sayılmaz (yeniden denemeye gerek yok)
    expect(repairCandidates(girdi({ seq: 7, versions, ops, now })).settling).toBe(false);
    const exact = { records: new Map<string, string>(), ops: new Set<string>() };
    expect(repairCandidates(girdi({ seq: 5, versions, ops, now, exact })).records).toEqual(['eski', 'yeni']);
  });

  it('bir turda en çok REPAIR_MAX_RECORDS kayıt, geliş sırasıyla', () => {
    const versions = Array.from({ length: REPAIR_MAX_RECORDS + 10 }, (_, i) => ({ id: `k${i}`, hlc: hlc(100 + i, 'a'), n: REPAIR_MAX_RECORDS + 10 - i }));
    const { records } = repairCandidates(girdi({ seq: 0, versions }));
    expect(records).toHaveLength(REPAIR_MAX_RECORDS);
    expect(records[0]).toBe(`k${REPAIR_MAX_RECORDS + 9}`);
  });
});
