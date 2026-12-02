import { UserError } from '../core';
import type { RecordPayload } from '../core';
import { androidAppsOf, type PasskeyData } from '../types/Parola';
import type { RecordSummary } from './recordSummary';
import { siteOf } from './recordView';

/**
 * Geçiş anahtarını başka kayda taşıma (kayıt ayrıntısı › Geçiş anahtarı › Başka kayda taşı): anahtar ayrı kayıt olarak
 * geldiyse (sitede kullanıcı adı "deniz", anahtarda "deniz@gmail.com") kullanıcı onu kendi hesabına taşır. Hedefin parolası,
 * kodu ve bağlı uygulaması kalır; kayıtta tek anahtar olur. Kaynakta anahtardan başka bir şey yoksa (parola, kod, bağlı
 * uygulama, bilinmeyen gizli alan) kaynak silinir (source undefined), varsa anahtarsız kalır.
 */
export function passkeyMove(from: RecordPayload, to: RecordPayload): { target: RecordPayload; source: RecordPayload | undefined } {
  const { passkey, ...rest } = from.data;
  if (!passkey) throw new UserError('Bu kayıtta geçiş anahtarı yok.');
  if (to.data.passkey) throw new UserError('Seçilen kayıtta zaten geçiş anahtarı var.');
  const target = { data: { ...to.data, passkey }, metadata: to.metadata };
  const { kullaniciAdi: _user, parola, otp, ...unknown } = rest;
  const holdsMore =
    Boolean(parola || otp || androidAppsOf(from.metadata).length > 0 || from.metadata.ios) || Object.values(unknown).some((value) => value !== undefined && value !== '');
  return { target, source: holdsMore ? { data: rest, metadata: from.metadata } : undefined };
}

/**
 * Geçiş anahtarının taşınabileceği kayıtlar: anahtarı olmayan diğer kayıtlar; anahtarın sitesinin kayıtları önce. Önerilen
 * (suggested, en başta, seçili açılır): sitede kullanıcı adı anahtardakiyle ya da e-postanın @ öncesiyle aynı olan kayıt
 * ("deniz" ↔ "deniz@gmail.com"); öyle kayıt yoksa sitenin tek kaydı.
 */
export function passkeyTargets(
  records: readonly RecordSummary[],
  from: RecordSummary,
): Array<{ record: RecordSummary; sameSite: boolean; suggested: boolean }> {
  const passkey = from.passkey;
  if (!passkey) return [];
  const site = siteOf(`https://${passkey.rpId}`);
  const normal = (name: string) => name.trim().toLocaleLowerCase('tr');
  const names = new Set([normal(passkey.userName), normal(passkey.userName.split('@')[0])]);
  const candidates = records.filter((record) => record.id !== from.id && !record.passkey);
  const same = candidates.filter((record) => siteOf(record.metadata.url) === site);
  const named = same.filter((record) => names.has(normal(record.kullaniciAdi)));
  const suggested = named.length === 1 ? named[0] : named.length === 0 && same.length === 1 ? same[0] : undefined;
  return [
    ...(suggested ? [suggested] : []),
    ...same.filter((record) => record !== suggested),
    ...candidates.filter((record) => !same.includes(record)),
  ].map((record) => ({ record, sameSite: same.includes(record), suggested: record === suggested }));
}

/**
 * passkeyChanges'in bakacağı kayıtlar, özetlerden (VaultApp yalnız bunların tam içeriğini çözer): anahtarı olan kayıtlar
 * (aynı anahtar ya da aynı hesabın anahtarı), anahtarların sitelerinin kayıtları ve kullanıcının seçtiği kayıtlar. Diğer
 * kayıtlar kararı değiştirmez.
 */
export function passkeyCandidates(
  records: readonly RecordSummary[],
  passkeys: readonly PasskeyData[],
  targets: Readonly<Record<string, string>> = {},
): string[] {
  const sites = new Set(passkeys.map((passkey) => siteOf(`https://${passkey.rpId}`)));
  const chosen = new Set(Object.values(targets));
  return records
    .filter((record) => record.passkey || chosen.has(record.id) || (siteOf(record.metadata.url) !== undefined && sites.has(siteOf(record.metadata.url))))
    .map((record) => record.id);
}

/** Bekleyen anahtarın hedefi: kullanıcı oluştururken "Yeni kayıt"ı seçti (kayıt kimliği yerine). */
export const NEW_RECORD_TARGET = 'yeni';

/**
 * Yeni geçiş anahtarlarının kasaya yazılışı (AGENTS.md 3.15; iPhone'un uzantısının bekleme deposundan gelenler): aynı
 * sitenin aynı kullanıcısının anahtarı yenisiyle değişir; değilse kullanıcının oluştururken seçtiği kayda eklenir (targets:
 * anahtar kimliği → kayıt kimliği ya da NEW_RECORD_TARGET); seçim yoksa ya da seçilen kayıt artık yoksa veya anahtarı
 * olmuşsa aynı site ve kullanıcı adlı anahtarsız kayda eklenir, yoksa yeni kayıt olur. Kasada zaten olan anahtar yeniden
 * yazılmaz.
 */
export function passkeyChanges(
  records: ReadonlyArray<readonly [string, RecordPayload]>,
  passkeys: readonly PasskeyData[],
  targets: Readonly<Record<string, string>> = {},
): Array<{ id?: string; payload: RecordPayload }> {
  const current = new Map(records);
  const changes: Array<{ id?: string; payload: RecordPayload }> = [];
  for (const passkey of passkeys) {
    const payloads = [...current.values(), ...changes.map((change) => change.payload)];
    if (payloads.some((payload) => payload.data.passkey?.credentialId === passkey.credentialId)) continue;
    const site = siteOf(`https://${passkey.rpId}`);
    const user = passkey.userName.trim().toLocaleLowerCase('tr');
    const same = ({ data }: RecordPayload) => data.passkey?.rpId === passkey.rpId && data.passkey.userHandle === passkey.userHandle;
    const account = ({ data, metadata }: RecordPayload) =>
      !data.passkey && siteOf(metadata.url) === site && data.kullaniciAdi.trim().toLocaleLowerCase('tr') === user;
    const entries = [...current];
    const chosen = targets[passkey.credentialId];
    const picked = chosen && chosen !== NEW_RECORD_TARGET ? current.get(chosen) : undefined;
    const target =
      entries.find(([, payload]) => same(payload)) ??
      (picked && !picked.data.passkey ? ([chosen, picked] as const) : undefined) ??
      (chosen === NEW_RECORD_TARGET ? undefined : entries.find(([, payload]) => account(payload)));
    const lastUpdated = new Date(passkey.createdAt).toISOString();
    if (target) {
      const [id, payload] = target;
      const next = { data: { ...payload.data, passkey }, metadata: { ...payload.metadata, lastUpdated } };
      current.set(id, next);
      const earlier = changes.findIndex((change) => change.id === id);
      if (earlier >= 0) changes.splice(earlier, 1);
      changes.push({ id, payload: next });
    } else {
      changes.push({
        payload: { data: { kullaniciAdi: passkey.userName, parola: '', passkey }, metadata: { url: `https://${passkey.rpId}`, lastUpdated } },
      });
    }
  }
  return changes;
}
