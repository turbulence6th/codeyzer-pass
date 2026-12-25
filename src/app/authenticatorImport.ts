import { buildOtpAuth, bytesToBase32, isOtpMigration, parseOtpAuth, parseOtpMigration, UserError } from '../core';
import type { MigrationBatch } from '../core';
import type { ParolaData, ParolaMetadata } from '../types/Parola';
import { siteOf } from './recordView';
import type { RecordSummary } from './recordSummary';
import type { MsgId } from '../i18n';
import { t } from '../i18n/locale';

/**
 * Google Authenticator'dan toplu aktarma. Hesaplar aktarma QR'larından okunur; her hesabın nereye gideceğini kullanıcı
 * seçer: var olan bir kayda bağlanır, sadece kodu olan yeni kayıt olur ya da atlanır. Öneriler sadece varsayılan seçimdir.
 */
export interface AuthenticatorAccount {
  /** Seçimlerin anahtarı: kullanılabilen hesapta anahtarın kendisinden türer (aynı QR iki kez okunsa da bir kez sayılır). */
  key: string;
  issuer?: string;
  account?: string;
  /** Kayda yazılacak otpauth bağlantısı; kullanılamayan hesapta yok. */
  otp?: string;
  /** Kullanılamama nedeni (sayaç tabanlı kod gibi). */
  unsupported?: MsgId;
  /** Aynı anahtar zaten bu kayıtta. */
  existing?: string;
  /** Aynı site ve kullanıcı adlı tek kayıt. */
  suggestion?: string;
}

export type AuthenticatorChoice = { kind: 'skip' } | { kind: 'new' } | { kind: 'attach'; recordId: string };

/** Karşılaştırma için sade ad: "Git Hub" ve "github" aynı, Türkçe harfler sadeleşir. */
function simplify(text?: string): string {
  return (text ?? '')
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]/g, '');
}

/** Kaydın site adları: kayıttaki ad ve kayıt edilebilir alan adının ilk parçası (github.com → github). */
function siteNames(record: RecordSummary): string[] {
  const meta = record.metadata;
  const domain = siteOf(meta.url);
  return [simplify(meta.serviceName), simplify(domain?.split('.')[0])].filter(Boolean);
}

function suggest(issuer: string | undefined, account: string | undefined, records: readonly RecordSummary[]): string | undefined {
  const site = simplify(issuer);
  if (!site) return undefined;
  const user = account?.trim().toLocaleLowerCase('tr') ?? '';
  const sameSite = records.filter((record) => siteNames(record).includes(site));
  const matches = user
    ? sameSite.filter((record) => record.kullaniciAdi.trim().toLocaleLowerCase('tr') === user)
    : sameSite.length === 1
      ? sameSite
      : [];
  return matches.length === 1 ? matches[0].id : undefined;
}

/**
 * İşletim sisteminin açtırdığı kurulum bağlantısı: Google Authenticator'ın aktarma kodu olduğu gibi, sitenin tek hesaplık
 * otpauth bağlantısı tek hesaplı bir aktarma gibi okunur; ikisinde de kullanıcı hesabın nereye gideceğini seçer.
 * Okunamayan ya da sayaç tabanlı (HOTP) bağlantı OtpFormatError fırlatır.
 */
export function setupLinkBatch(link: string): MigrationBatch {
  if (isOtpMigration(link)) return parseOtpMigration(link);
  const params = parseOtpAuth(link);
  const labels = { ...(params.account && { account: params.account }), ...(params.issuer && { issuer: params.issuer }) };
  return { accounts: [{ ...labels, params }], batchId: 0, batchIndex: 0, batchSize: 1 };
}

/**
 * Aktarma penceresinin başlangıç durumu (AuthenticatorImportDialog): okuma adımı (firstCode okunmuş gelir) ya da kurulum
 * bağlantısında seçim adımı; pencere kaybolunca boş, kapanırken undefined (dokunulmaz). failure: kod (okuma adımında
 * kalınır) ya da bağlantı (pencere kapanır) okunamadı.
 */
export interface AuthenticatorDialogStart {
  batches: MigrationBatch[];
  step: 'read' | 'choose';
  failure?: { source: 'code' | 'link'; error: unknown };
}

export function authenticatorDialogStart(input: {
  phase: 'open' | 'closing' | 'closed';
  link?: string;
  firstCode?: string;
}): AuthenticatorDialogStart | undefined {
  // Kapanırken pencere olduğu gibi kalır (çıkış geçişinde boşalmaz); kaybolunca okunan kodlar (ham kod anahtarları)
  // bırakılır: bileşen kapalıyken de yerinde durur (AGENTS.md 1.4)
  if (input.phase === 'closing') return undefined;
  if (input.phase === 'closed') return { batches: [], step: 'read' };
  if (input.link === undefined) {
    try {
      return { batches: input.firstCode ? [parseOtpMigration(input.firstCode)] : [], step: 'read' };
    } catch (error) {
      return { batches: [], step: 'read', failure: { source: 'code', error } };
    }
  }
  try {
    return { batches: [setupLinkBatch(input.link)], step: 'choose' };
  } catch (error) {
    return { batches: [], step: 'read', failure: { source: 'link', error } };
  }
}

/**
 * Kasadaki doğrulama kodlarının anahtarları (base32) → kayıt kimliği: aynı anahtar ikinci kez eklenmesin diye. Çağıran
 * (VaultApp.authenticatorAccounts) kodu olan kayıtları yalnız bunun için çözer; anahtarlar oradan çıkmaz.
 */
export function vaultOtpKeys(records: ReadonlyArray<{ id: string; otp?: string }>): Map<string, string> {
  const inVault = new Map<string, string>();
  for (const { id, otp } of records) {
    if (!otp) continue;
    try {
      inVault.set(bytesToBase32(parseOtpAuth(otp).secret), id);
    } catch {
      // Okunamayan kayıtlı anahtar eşleşmez
    }
  }
  return inVault;
}

/** Okunan QR parçalarındaki hesaplar, kasadaki kayıtlara (özetler ve kodların anahtarları: vaultOtpKeys) göre işaretli. */
export function authenticatorAccounts(batches: MigrationBatch[], records: readonly RecordSummary[], inVault: ReadonlyMap<string, string> = new Map()): AuthenticatorAccount[] {
  const seen = new Set<string>();
  const accounts: AuthenticatorAccount[] = [];
  for (const batch of [...batches].sort((a, b) => a.batchIndex - b.batchIndex)) {
    batch.accounts.forEach((migrated, index) => {
      const labels = { ...(migrated.issuer && { issuer: migrated.issuer }), ...(migrated.account && { account: migrated.account }) };
      if (!migrated.params) {
        const key = `${batch.batchId}-${batch.batchIndex}-${index}`;
        if (seen.has(key)) return;
        seen.add(key);
        accounts.push({ key, ...labels, unsupported: migrated.unsupported });
        return;
      }
      const key = bytesToBase32(migrated.params.secret);
      if (seen.has(key)) return;
      seen.add(key);
      const existing = inVault.get(key);
      const suggestion = suggest(migrated.issuer, migrated.account, records);
      accounts.push({
        key,
        ...labels,
        otp: buildOtpAuth(migrated.params),
        ...(existing && { existing }),
        ...(suggestion && { suggestion }),
      });
    });
  }
  return accounts;
}

/** Varsayılan seçim: anahtar zaten kasadaysa atla, önerilen kayıt varsa ona bağla, yoksa yeni kayıt. */
export function defaultChoice(account: AuthenticatorAccount): AuthenticatorChoice {
  if (!account.otp || account.existing) return { kind: 'skip' };
  if (account.suggestion) return { kind: 'attach', recordId: account.suggestion };
  return { kind: 'new' };
}

/** Birden çok hesabın bağlandığı kayıtlar: bir kayıtta tek kod olur. */
export function choiceConflicts(choices: AuthenticatorChoice[]): Set<string> {
  const counts = new Map<string, number>();
  for (const choice of choices) {
    if (choice.kind === 'attach') counts.set(choice.recordId, (counts.get(choice.recordId) ?? 0) + 1);
  }
  return new Set(Array.from(counts).filter(([, count]) => count > 1).map(([recordId]) => recordId));
}

/**
 * Seçimlere göre kasaya yazılacaklar (VaultApp.importRecords): bağlanan kayıtta sadece kod değişir, yeni kayıt sadece
 * koddan oluşur (web adresi sonra eklenebilir). Seçim hatalıysa (aynı kayda iki kod, olmayan kayıt) hata fırlatır.
 */
export function authenticatorEntries(
  accounts: AuthenticatorAccount[],
  choices: Record<string, AuthenticatorChoice>,
  records: readonly RecordSummary[],
  newId: () => string
): Array<{ id: string; data: Partial<ParolaData>; metadata?: ParolaMetadata }> {
  if (choiceConflicts(Object.values(choices)).size > 0) throw new UserError('Aynı kayda birden çok kod bağlanamaz.');
  const entries: Array<{ id: string; data: Partial<ParolaData>; metadata?: ParolaMetadata }> = [];
  for (const account of accounts) {
    const choice = choices[account.key] ?? defaultChoice(account);
    if (!account.otp || choice.kind === 'skip') continue;
    if (choice.kind === 'attach') {
      // Kayıtta yalnız kod değişir: gerisi kasada tam içerikten korunur (VaultApp.importRecords)
      if (!records.some((record) => record.id === choice.recordId)) throw new UserError('Seçilen kayıt artık kasada yok.');
      entries.push({ id: choice.recordId, data: { otp: account.otp } });
    } else {
      entries.push({
        id: newId(),
        data: { kullaniciAdi: account.account ?? '', parola: '', otp: account.otp },
        metadata: { serviceName: account.issuer || account.account || t('Doğrulama kodu') },
      });
    }
  }
  return entries;
}
