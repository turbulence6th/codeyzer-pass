import { describe, expect, it } from 'vitest';
import type { RecordSummary } from '../../app/recordSummary';
import { editOf, valuesOf } from '../../ui/recordEdit';

const ilk = valuesOf({
  data: { kullaniciAdi: 'deniz', parola: 'eski-parola', not: 'eski not' },
  metadata: { serviceName: 'GitHub', url: 'github.com' },
});
const kayit = (metadata: Record<string, unknown>) => ({ metadata }) as unknown as RecordSummary;

describe('kaydet yalnız kullanıcının değiştirdiği alanları yazar (inceleme, 25 Aralık 2026: açık formdaki eski parola eşitlemeyle gelen yeniyi eziyordu)', () => {
  it('yalnız not değiştiyse veride yalnız not gider: başka cihazdan gelen yeni parola korunur', () => {
    const edit = editOf({ ...ilk, not: 'yeni not' }, undefined, kayit({ serviceName: 'GitHub', url: 'github.com' }), ilk);
    expect(edit.data).toEqual({ not: 'yeni not' });
  });

  it('dokunulmayan site adı ve adres kaydın güncel halinden gelir', () => {
    // Başka cihaz bu arada adresi değiştirdi; kullanıcı yalnız adı değiştirdi
    const edit = editOf({ ...ilk, serviceName: 'GitHub İş' }, undefined, kayit({ serviceName: 'GitHub', url: 'github.com/login', uyariGizli: true }), ilk);
    expect(edit.metadata).toMatchObject({ serviceName: 'GitHub İş', url: 'github.com/login', uyariGizli: true });
  });

  it('değişen alanlar yazılır, silinen not ve kod kaldırılır', () => {
    const kodlu = { ...ilk, otp: 'otpauth://totp/a?secret=AAAA' };
    const edit = editOf({ ...kodlu, parola: 'yeni-parola', not: '', otp: '' }, undefined, kayit({ serviceName: 'GitHub' }), kodlu);
    expect(edit.data).toEqual({ parola: 'yeni-parola', not: undefined, otp: undefined });
  });

  it('yeni kayıtta her alan yazılır (aramadan gelen ad dahil)', () => {
    const bos = valuesOf(undefined, 'Notion');
    const edit = editOf({ ...bos, parola: 'p' }, undefined, undefined, undefined);
    expect(edit.data).toEqual({ kullaniciAdi: '', parola: 'p', otp: undefined, not: undefined });
    expect(edit.metadata?.serviceName).toBe('Notion');
  });
});
