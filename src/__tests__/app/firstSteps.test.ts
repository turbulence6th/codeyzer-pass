// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { emptyVaultLead, firstSteps, MAX_FIRST_STEPS } from '../../app/firstSteps';
import type { PermissionItem } from '../../app/permissions';

const autofill = (status: PermissionItem['status']): PermissionItem => ({ id: 'autofill', status, blocking: false });
const chrome = (status: PermissionItem['status']): PermissionItem => ({
  id: 'browserAutofill',
  status,
  blocking: false,
  detail: 'Chrome',
  target: 'com.android.chrome',
});

describe('firstSteps', () => {
  it('tek cihazlı, otomatik doldurması olmayan kasa: cihaz ekle ve kodları aktar', () => {
    expect(firstSteps({ permissions: [], saveLogins: false, paired: false, canImport: false })).toEqual([{ kind: 'device' }, { kind: 'codes' }]);
  });

  it('otomatik doldurma kapalıysa önce o; kaydetme önerisi aynı adımda söylenir', () => {
    expect(firstSteps({ permissions: [autofill('denied')], saveLogins: true, paired: false, canImport: false })).toEqual([
      { kind: 'autofill', saveLogins: true },
      { kind: 'device' },
      { kind: 'codes' },
    ]);
  });

  it("Chrome Codeyzer Pass'e sormuyorsa adımı tarayıcının adıyla; en fazla üç adım", () => {
    const steps = firstSteps({ permissions: [autofill('granted'), chrome('denied')], saveLogins: true, paired: false, canImport: true });
    expect(steps).toHaveLength(MAX_FIRST_STEPS);
    expect(steps).toEqual([
      { kind: 'browser', browser: 'Chrome', target: 'com.android.chrome' },
      { kind: 'import' },
      { kind: 'device' },
    ]);
  });

  it('tarayıcı adımı sistemin otomatik doldurması açılınca gelir: önce hizmet seçilir, cihaz adımı sığar', () => {
    // 23 Aralık 2026, ilk kullanım denetimi: Android'de iki doldurma kartı birden çıkıyor, "Diğer cihazına da kur" hiç görünmüyordu
    expect(firstSteps({ permissions: [autofill('denied'), chrome('denied')], saveLogins: true, paired: false, canImport: true })).toEqual([
      { kind: 'autofill', saveLogins: true },
      { kind: 'import' },
      { kind: 'device' },
    ]);
    expect(firstSteps({ permissions: [autofill('unknown'), chrome('denied')], saveLogins: true, paired: false, canImport: false })).toEqual([
      { kind: 'device' },
      { kind: 'codes' },
    ]);
  });

  it('otomatik doldurma açık ve kaydetme önerisi varsa yalnız bilgi olarak söylenir', () => {
    expect(firstSteps({ permissions: [autofill('granted'), chrome('granted')], saveLogins: true, paired: true, canImport: false })).toEqual([
      { kind: 'codes' },
      { kind: 'saves' },
    ]);
  });

  it('durumu bilinmeyen izin adım çıkarmaz (tarayıcının bildirmediği ayar, henüz sorulmamış izin)', () => {
    expect(firstSteps({ permissions: [autofill('unknown'), chrome('unknown')], saveLogins: true, paired: true, canImport: false })).toEqual([{ kind: 'codes' }]);
  });

  it("dosya seçilebilen cihazda Chrome'daki parolaları taşıma adımı tarayıcı adımından sonra, cihaz adımından önce gelir", () => {
    expect(firstSteps({ permissions: [], saveLogins: false, paired: false, canImport: true })).toEqual([{ kind: 'import' }, { kind: 'device' }, { kind: 'codes' }]);
    expect(firstSteps({ permissions: [autofill('denied')], saveLogins: false, paired: false, canImport: true })).toEqual([
      { kind: 'autofill', saveLogins: false },
      { kind: 'import' },
      { kind: 'device' },
    ]);
    expect(firstSteps({ permissions: [autofill('granted'), chrome('denied')], saveLogins: false, paired: true, canImport: true })).toEqual([
      { kind: 'browser', browser: 'Chrome', target: 'com.android.chrome' },
      { kind: 'import' },
      { kind: 'codes' },
    ]);
  });

  it('eklenti köprüsü olan cihazda bağlı tarayıcı yoksa eklenti adımı ilk sırada; varsa ya da bilinmiyorsa çıkmaz', () => {
    expect(firstSteps({ permissions: [], saveLogins: false, paired: false, canImport: true, extensionMissing: true })).toEqual([
      { kind: 'extension' },
      { kind: 'import' },
      { kind: 'device' },
    ]);
    expect(firstSteps({ permissions: [], saveLogins: false, paired: false, canImport: true, extensionMissing: false })).toEqual([
      { kind: 'import' },
      { kind: 'device' },
      { kind: 'codes' },
    ]);
    // Mac: otomatik doldurma da kapalıysa eklentiden sonra
    expect(firstSteps({ permissions: [autofill('denied')], saveLogins: false, paired: false, canImport: true, extensionMissing: true })).toEqual([
      { kind: 'extension' },
      { kind: 'autofill', saveLogins: false },
      { kind: 'import' },
    ]);
  });
});

describe('emptyVaultLead', () => {
  it('otomatik doldurma kapalı ve sistem girilen parolayı kaydetmeyi öneriyorsa giriş metni onu öne çıkarır', () => {
    expect(emptyVaultLead(firstSteps({ permissions: [autofill('denied')], saveLogins: true, paired: false, canImport: true }))).toBe('autofill');
  });

  it('kaydetme önerisi yoksa ya da otomatik doldurma açıksa olağan metin', () => {
    expect(emptyVaultLead(firstSteps({ permissions: [autofill('denied')], saveLogins: false, paired: false, canImport: true }))).toBe('add');
    expect(emptyVaultLead(firstSteps({ permissions: [autofill('granted')], saveLogins: true, paired: false, canImport: true }))).toBe('add');
    expect(emptyVaultLead([])).toBe('add');
  });
});
