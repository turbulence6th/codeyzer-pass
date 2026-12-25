// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formSourceAction } from '../../ui/recordFormSource';

describe('kayıt formunun kaynağı', () => {
  it('açılınca form baştan kurulur', () => {
    expect(formSourceAction(undefined, { phase: 'open' })).toBe('reset');
    expect(formSourceAction({ phase: 'closed' }, { phase: 'open', recordId: 'a', hlc: '1' })).toBe('reset');
  });

  it('kapanırken yeniden açılınca da form baştan kurulur', () => {
    expect(formSourceAction({ phase: 'closing', recordId: 'a', hlc: '1' }, { phase: 'open', recordId: 'a', hlc: '1' })).toBe('reset');
  });

  it('başka bir kayıt açılınca form baştan kurulur', () => {
    expect(formSourceAction({ phase: 'open', recordId: 'a', hlc: '1' }, { phase: 'open', recordId: 'b', hlc: '1' })).toBe('reset');
  });

  it('kapanırken değerler yerinde kalır (pencere kaybolurken boşalmaz), bekleyen çözüm bırakılır', () => {
    expect(formSourceAction({ phase: 'open', recordId: 'a', hlc: '1' }, { phase: 'closing', recordId: 'a', hlc: '1' })).toBe('stop');
    // Kapanırken kaynak değişse de (kayıt bırakıldı) form olduğu gibi kalır
    expect(formSourceAction({ phase: 'closing', recordId: 'a', hlc: '1' }, { phase: 'closing' })).toBe('keep');
  });

  it('pencere kaybolunca değerler bırakılır: parola, kod anahtarı ve not kapalı formda kalmaz (AGENTS.md 1.4)', () => {
    expect(formSourceAction({ phase: 'closing', recordId: 'a', hlc: '1' }, { phase: 'closed', recordId: 'a', hlc: '1' })).toBe('clear');
    expect(formSourceAction({ phase: 'closing' }, { phase: 'closed' })).toBe('clear');
    // Geçişsiz kapanış (açıktan doğrudan kayboldu) da bırakır
    expect(formSourceAction({ phase: 'open' }, { phase: 'closed' })).toBe('clear');
  });

  it('hiç açılmamış ya da bırakılmış formda bırakılacak bir şey yok', () => {
    expect(formSourceAction(undefined, { phase: 'closed' })).toBe('keep');
    expect(formSourceAction({ phase: 'closed' }, { phase: 'closed', recordId: 'a', hlc: '2' })).toBe('keep');
  });

  it('düzenlerken kayıt eşitlemeyle değişirse yazılanlar korunur: form yeniden kurulmaz', () => {
    // Başka cihazdan gelen sürüm (yeni hlc) kullanıcının yazdıklarını siliyordu
    expect(formSourceAction({ phase: 'open', recordId: 'a', hlc: '1' }, { phase: 'open', recordId: 'a', hlc: '2' }, true)).toBe('keep');
  });

  it('kullanıcı bir şey yazmadıysa eşitlemeyle gelen yeni sürüm forma yeniden okunur (alanlar boşalmadan)', () => {
    expect(formSourceAction({ phase: 'open', recordId: 'a', hlc: '1' }, { phase: 'open', recordId: 'a', hlc: '2' }, false)).toBe('reload');
  });
});
