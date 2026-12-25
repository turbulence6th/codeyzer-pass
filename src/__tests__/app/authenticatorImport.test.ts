// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import {
  authenticatorAccounts,
  authenticatorEntries,
  vaultOtpKeys,
  choiceConflicts,
  defaultChoice,
  setupLinkBatch,
  authenticatorDialogStart,
} from '../../app/authenticatorImport';
import { VaultApp } from '../../app/VaultApp';
import { bytesToBase32, parseOtpAuth, parseOtpMigration, UserError } from '../../core';
import type { RecordSummary } from '../../app/recordSummary';
import { ozet } from './ozet';
import { kayit, testPlatform } from './appTestHelpers';

// otpMigration.test.ts'deki Python'la üretilmiş iki parçalı aktarma
const FIRST =
  'otpauth-migration://offline?data=CjwKFEhlbGxvId6tvu9IZWxsbyHerb7vEhZHaXRIdWI6ZGVuaXpAb3JuZWsuY29tGgZHaXRIdWIgASgBMAIKLwoUMTIzNDU2Nzg5MDEyMzQ1Njc4OTASBWRlbml6GgpDbG91ZGZsYXJlIAIoAjACCjIKFEhlbGxvId6tvu9IZWxsbyHerb7vEgtFc2tpIHNheWHDpxoFQmFua2EgASgBMAE4BQotChQxMjM0NTY3ODkwMTIzNDU2Nzg5MBIJbWQ1IGhlc2FwGgRFc2tpIAQoATACEAEYAiAAKIetSw%3D%3D';
const SECOND = 'otpauth-migration://offline?data=CjsKFFRlc3RTZWNyZXRTdXBlclNlY3JlEhdUw7xya8OnZSBhZCDEn8O8xZ9pw7bDpxoExLDFnyAAKAAwABABGAIgASiHrUs%3D';
const GITHUB_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

function kayitlar(...items: Array<{ id: string; site: string; url?: string; user: string; otp?: string }>): RecordSummary[] {
  return items.map((item) =>
    ozet({
      id: item.id,
      hlc: '001793255430153:000000:mac',
      payload: { data: { kullaniciAdi: item.user, parola: 'gizli', ...(item.otp && { otp: item.otp }) }, metadata: { serviceName: item.site, url: item.url } },
    })
  );
}

describe('Google Authenticator aktarması: hesaplar ve seçimler', () => {
  const batches = [parseOtpMigration(SECOND), parseOtpMigration(FIRST)];

  it('parçalar sırayla birleşmeli; aynı QR iki kez okunduysa hesaplar bir kez sayılmalı', () => {
    const accounts = authenticatorAccounts([...batches, parseOtpMigration(FIRST)], []);
    expect(accounts.map((account) => account.issuer)).toEqual(['GitHub', 'Cloudflare', 'Banka', 'Eski', 'İş']);
    expect(accounts[2]).toMatchObject({ unsupported: 'Sayaç tabanlı kod' });
    expect(accounts[2].otp).toBeUndefined();
    expect(bytesToBase32(parseOtpAuth(accounts[0].otp as string).secret)).toBe(GITHUB_SECRET);
  });

  it('aynı site ve kullanıcı adlı tek kayıt önerilmeli; kullanıcı adı farklıysa ya da site tutmuyorsa önerilmemeli', () => {
    const records = kayitlar(
      { id: 'gh', site: 'Git Hub', url: 'https://github.com/login', user: 'Deniz@Ornek.com' },
      { id: 'cf', site: 'Cloudflare', user: 'baska-hesap' },
      { id: 'is', site: 'iş', user: 'kimse' },
    );
    const [github, cloudflare, , , is] = authenticatorAccounts(batches, records);
    expect(github.suggestion).toBe('gh');
    expect(defaultChoice(github)).toEqual({ kind: 'attach', recordId: 'gh' });
    expect(cloudflare.suggestion).toBeUndefined();
    expect(defaultChoice(cloudflare)).toEqual({ kind: 'new' });
    expect(is.suggestion).toBeUndefined();
  });

  it('anahtarı zaten kasada olan hesap işaretlenmeli ve varsayılan olarak atlanmalı; kullanılamayan hesap atlanmalı', () => {
    const records = kayitlar({ id: 'gh', site: 'GitHub', user: 'x', otp: `otpauth://totp/GitHub:x?secret=${GITHUB_SECRET}` });
    // Kasadaki kodların anahtarları listede yoktur: VaultApp yalnız kodlu kayıtları çözer (vaultOtpKeys)
    const keys = vaultOtpKeys([{ id: 'gh', otp: `otpauth://totp/GitHub:x?secret=${GITHUB_SECRET}` }, { id: 'bozuk', otp: 'otpauth://totp/x' }]);
    expect(authenticatorAccounts(batches, records)[0].existing).toBeUndefined();
    const [github, , hotp] = authenticatorAccounts(batches, records, keys);
    expect(github.existing).toBe('gh');
    expect(defaultChoice(github)).toEqual({ kind: 'skip' });
    expect(defaultChoice(hotp)).toEqual({ kind: 'skip' });
  });

  it('seçimlere göre: bağlanan kayıtta sadece kod değişir, yeni kayıt sadece koddur, atlanan yazılmaz; çakışma reddedilir', () => {
    const records = kayitlar({ id: 'gh', site: 'GitHub', url: 'github.com', user: 'deniz@ornek.com' });
    const accounts = authenticatorAccounts(batches, records);
    const [github, cloudflare, , , is] = accounts;
    let next = 0;
    const entries = authenticatorEntries(
      accounts,
      { [github.key]: { kind: 'attach', recordId: 'gh' }, [cloudflare.key]: { kind: 'new' }, [is.key]: { kind: 'skip' } },
      records,
      () => `yeni-${++next}`,
    );
    // Bağlanan kayıtta yalnız kod: gerisi kasada tam içerikten korunur (VaultApp.importRecords)
    expect(entries).toEqual([
      { id: 'gh', data: { otp: github.otp } },
      { id: 'yeni-1', data: { kullaniciAdi: 'deniz', parola: '', otp: cloudflare.otp }, metadata: { serviceName: 'Cloudflare' } },
    ]);

    const both = { [github.key]: { kind: 'attach' as const, recordId: 'gh' }, [cloudflare.key]: { kind: 'attach' as const, recordId: 'gh' } };
    expect(choiceConflicts(Object.values(both))).toEqual(new Set(['gh']));
    expect(() => authenticatorEntries(accounts, both, records, () => 'x')).toThrow('Aynı kayda');
    // İleti kullanıcı içindir: arayüz olduğu gibi gösterir (inceleme bulgusu A7)
    expect(() => authenticatorEntries(accounts, both, records, () => 'x')).toThrow(UserError);
    // Seçim yapılırken kayıt başka cihazda silindi
    const gone = { [github.key]: { kind: 'attach' as const, recordId: 'silindi' } };
    expect(() => authenticatorEntries(accounts, gone, records, () => 'x')).toThrow(UserError);
    expect(() => authenticatorEntries(accounts, gone, records, () => 'x')).toThrow('Seçilen kayıt artık kasada yok.');
  });

  it('kurulum bağlantısı (macOS açtırır): sitenin otpauth bağlantısı tek hesaplı aktarma, aktarma kodu olduğu gibi; HOTP reddedilir', () => {
    const records = kayitlar({ id: 'gh', site: 'GitHub', url: 'github.com', user: 'deniz@ornek.com' });
    const [github] = authenticatorAccounts([setupLinkBatch(`otpauth://totp/GitHub:deniz@ornek.com?secret=${GITHUB_SECRET}&issuer=GitHub`)], records);
    expect(github).toMatchObject({ issuer: 'GitHub', account: 'deniz@ornek.com', suggestion: 'gh' });
    expect(bytesToBase32(parseOtpAuth(github.otp as string).secret)).toBe(GITHUB_SECRET);
    expect(defaultChoice(github)).toEqual({ kind: 'attach', recordId: 'gh' });

    expect(setupLinkBatch(SECOND).accounts.map((account) => account.issuer)).toEqual(['İş']);
    expect(() => setupLinkBatch(`otpauth://hotp/Banka:deniz?secret=${GITHUB_SECRET}&counter=1`)).toThrow();
    expect(() => setupLinkBatch('otpauth://totp/bozuk')).toThrow();
  });

  it('uygulamada: aktarılan kodlar kayda bağlanır ve eşitlenecek kasaya yazılır; parola ve diğer alanlar korunur', async () => {
    const app = new VaultApp(testPlatform().platform);
    try {
      await app.start();
      await app.createVault('MacBook');
      const gh = await app.saveRecord(kayit('GitHub', 'deniz@ornek.com', 'gh-parola', 'github.com'));
      const accounts = await app.authenticatorAccounts(batches);
      const choices = Object.fromEntries(accounts.map((account) => [account.key, defaultChoice(account)]));
      await app.importRecords(authenticatorEntries(accounts, choices, app.getState().records, () => crypto.randomUUID()));

      const records = app.getState().records;
      const github = await app.revealRecord(gh);
      expect(github.data).toMatchObject({ kullaniciAdi: 'deniz@ornek.com', parola: 'gh-parola' });
      expect(bytesToBase32(parseOtpAuth(github.data.otp as string).secret)).toBe(GITHUB_SECRET);
      // GitHub kayda bağlandı; Cloudflare ve İş yeni kayıt; HOTP ve MD5 atlandı
      expect(records.filter((record) => record.otp).map((record) => record.metadata.serviceName).sort()).toEqual([
        'Cloudflare',
        'GitHub',
        'İş',
      ]);

      // Aynı QR'ları yeniden aktarmak bir şey eklemez: hepsi zaten kasada
      const again = await app.authenticatorAccounts(batches);
      expect(again.filter((account) => account.otp).every((account) => defaultChoice(account).kind === 'skip')).toBe(true);
    } finally {
      app.lock();
    }
  });
});

describe('aktarma penceresinin başlangıcı', () => {
  it('açılınca okuma adımı; kurulum bağlantısında seçim adımı, okunamayan bağlantı pencereyi kapatır', () => {
    expect(authenticatorDialogStart({ phase: 'open' })).toEqual({ batches: [], step: 'read' });
    expect(authenticatorDialogStart({ phase: 'open', link: SECOND })).toMatchObject({ step: 'choose', batches: [{ accounts: [{ issuer: 'İş' }] }] });
    expect(authenticatorDialogStart({ phase: 'open', link: 'otpauth://totp/bozuk' })?.failure?.source).toBe('link');
    expect(authenticatorDialogStart({ phase: 'open', firstCode: 'otpauth-migration://offline?data=bozuk' })).toMatchObject({ step: 'read', batches: [], failure: { source: 'code' } });
  });

  it('kapanırken pencere olduğu gibi kalır: kaybolurken boşalmaz', () => {
    expect(authenticatorDialogStart({ phase: 'closing', link: SECOND })).toBeUndefined();
  });

  it('pencere kaybolunca okunan aktarma kodları (ham kod anahtarları) bırakılır: kapalı pencerede kalmaz (AGENTS.md 1.4)', () => {
    expect(authenticatorDialogStart({ phase: 'closed', link: SECOND })).toEqual({ batches: [], step: 'read' });
    expect(authenticatorDialogStart({ phase: 'closed' })).toEqual({ batches: [], step: 'read' });
  });
});
