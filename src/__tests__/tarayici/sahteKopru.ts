import { appendFileSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Masaüstü uygulamasının yerine geçen sahte native messaging köprüsü: Chrome onu eklenti için başlatır, istekleri
 * durum dosyasına göre cevaplar ve her isteği günlüğe yazar. Testler durum dosyasını değiştirerek kasayı kilitler.
 * Kayıt, tarayıcının geçici profil klasörüne yazılır (kullanıcının gerçek kaydına dokunmaz).
 */
export interface BridgeState {
  paired: boolean;
  unlocked: boolean;
  /** Bu adresteki sayfalar için hesaplar (gerçek uygulama kayıt edilebilir alan adına göre eşleştirir). */
  host: string;
  accounts: Array<{ id: string; title: string; username: string; otp?: boolean }>;
  credentials: Record<string, { username: string; password: string }>;
  /** Hesapların o anki doğrulama kodları (gerçek uygulama anahtardan hesaplar). */
  codes?: Record<string, string>;
  /** Uygulamanın tanımadığı istekler (eski sürüm): gerçek uygulama gibi "Geçersiz istek." der. */
  unrecognized?: string[];
  /** Eklentinin kaydettikleri (kaydet isteği). */
  saved?: Array<{ accountId?: string; record: { serviceName: string; url: string; username: string; password: string } }>;
  /** Kaydetme önerisinin "Güncelle"leri (parola-guncelle): kayıt ve yeni parola. */
  updated?: Array<{ accountId: string; password: string }>;
  /** Geri alınabilen son güncelleme: kaydın önceki parolası (gerçek uygulamada yalnız bellekte, VaultApp.undoUpdate). */
  undo?: { accountId: string; previous: string };
  /** Güncellemenin geri alınabildiği süre (ms); varsayılan 5 dakika. */
  undoMs?: number;
  /** "Geri al"ın cevabını zorlar: süre doldu ya da kayıt bu arada değişti. */
  undoResult?: 'expired' | 'changed';
}

export interface LoggedRequest {
  client: { id: string; key: string; name: string };
  request: { type: string; accountId?: string; url?: string; simgesiz?: true; login?: { username: string; password: string; trusted?: true } };
}

// Gerçek uygulama gibi: kasa kilitliyken hata kodu kilitli (src/app/extensionGateway.ts; liste kilidi bundan öğrenir).
// Kaydetme önerisinin kararı gerçek uygulamanınkinin sadeleşmişi (extensionGateway.ts › saveDecision; kuralın kendisi
// birim testlerinde): aynı kullanıcı adı ve parola sorulmaz, kullanıcı adı güvenilirse güncelleme, değilse yeni kayıt.
const HOST_PROGRAM = `
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const [stateFile, logFile] = process.argv.slice(2);
let buffer = Buffer.alloc(0);
function decide(state, login) {
  const host = URL.canParse(login.url) ? new URL(login.url).hostname : '';
  const accounts = host === state.host ? state.accounts : [];
  const same = accounts.filter((account) => account.username.trim().toLowerCase() === login.username.trim().toLowerCase());
  const passwordOf = (account) => state.credentials[account.id]?.password ?? '';
  const update = (account) => ({ state: 'guncelle', accountId: account.id, title: account.title, username: account.username });
  const create = same.length > 0 ? { state: 'yeni', existing: true } : { state: 'yeni' };
  if (login.kind === 'degistir') {
    for (const account of login.username ? same : accounts) {
      if (passwordOf(account) === login.password) return { state: 'yok' };
      if (login.trusted && passwordOf(account) === login.currentPassword) return update(account);
    }
    return login.username ? create : { state: 'yok' };
  }
  if (same.some((account) => passwordOf(account) === login.password)) return { state: 'yok' };
  return same.length > 0 && login.trusted ? update(same[0]) : create;
}
function answer(request) {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'));
  if (!state.paired) return { error: 'Bu tarayıcı onaylanmamış.', code: 'eslesmemis' };
  if (state.unrecognized?.includes(request.type)) return { error: 'Geçersiz istek.', code: 'gecersiz' };
  switch (request.type) {
    case 'durum':
      return { result: { unlocked: state.unlocked, deviceName: 'MacBook Air', unlockMethod: 'fingerprint' } };
    case 'kilit-ac':
      writeFileSync(stateFile, JSON.stringify({ ...state, unlocked: true }));
      return { result: true };
    case 'site-hesaplari': {
      // Gerçek uygulama gibi: 2048 karakteri geçen metin geçersiz istektir (src/services/desktopLink/protocol.ts)
      if (typeof request.url !== 'string' || request.url.length > 2048) return { error: 'Geçersiz istek.', code: 'gecersiz' };
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      const host = URL.canParse(request.url) ? new URL(request.url).hostname : '';
      return { result: host === state.host ? state.accounts : [] };
    }
    case 'kimlik-bilgisi':
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      return state.credentials[request.accountId] ? { result: state.credentials[request.accountId] } : { error: 'Kayıt yok.' };
    case 'dogrulama-kodu': {
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      const code = state.codes?.[request.accountId];
      return code ? { result: { code, expiresAt: Date.now() + 30000, period: 30 } } : { error: 'Bu hesapta doğrulama kodu yok.' };
    }
    case 'kayit-getir': {
      const account = state.accounts.find((candidate) => candidate.id === request.accountId);
      if (!state.unlocked || !account) return { error: 'Kayıt yok.' };
      return { result: { serviceName: account.title, url: 'http://' + state.host, username: account.username, password: state.credentials[account.id].password } };
    }
    case 'kaydet': {
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      const saved = state.saved ?? [];
      const id = request.accountId ?? 'yeni-' + (saved.length + 1);
      if (!request.accountId) state.accounts.push({ id, title: request.record.serviceName, username: request.record.username });
      state.credentials[id] = { username: request.record.username, password: request.record.password };
      writeFileSync(stateFile, JSON.stringify({ ...state, saved: [...saved, { accountId: request.accountId, record: request.record }] }));
      return { result: { id } };
    }
    case 'kaydetme-karari':
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      return { result: decide(state, request.login) };
    case 'parola-guncelle': {
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      const decision = decide(state, request.login);
      if (decision.state !== 'guncelle' || decision.accountId !== request.accountId) return { result: { updated: false } };
      const previous = state.credentials[request.accountId].password;
      state.credentials[request.accountId] = { ...state.credentials[request.accountId], password: request.login.password };
      const updated = [...(state.updated ?? []), { accountId: request.accountId, password: request.login.password }];
      writeFileSync(stateFile, JSON.stringify({ ...state, updated, undo: { accountId: request.accountId, previous } }));
      return { result: { updated: true, id: request.accountId, undoMs: state.undoMs ?? 300000 } };
    }
    case 'geri-al': {
      if (!state.unlocked) return { error: 'Kasa kilitli.', code: 'kilitli' };
      if (state.undoResult) return { result: state.undoResult };
      if (state.undo?.accountId !== request.accountId) return { result: 'expired' };
      state.credentials[request.accountId] = { ...state.credentials[request.accountId], password: state.undo.previous };
      writeFileSync(stateFile, JSON.stringify({ ...state, undo: undefined }));
      return { result: 'undone' };
    }
    default:
      return { error: 'Desteklenmiyor.' };
  }
}
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4) {
    const length = buffer.readUInt32LE(0);
    if (buffer.length < 4 + length) break;
    const message = JSON.parse(buffer.subarray(4, 4 + length).toString('utf8'));
    buffer = buffer.subarray(4 + length);
    appendFileSync(logFile, JSON.stringify(message) + '\\n');
    const body = Buffer.from(JSON.stringify({ id: message.id, ...answer(message.request) }));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    process.stdout.write(Buffer.concat([header, body]));
  }
});
`;

export function createFakeBridge(directory: string, extensionId: string, initial: BridgeState) {
  mkdirSync(directory, { recursive: true });
  const stateFile = path.join(directory, 'durum.json');
  const logFile = path.join(directory, 'istekler.jsonl');
  const program = path.join(directory, 'kopru.mjs');
  const launcher = path.join(directory, 'kopru.sh');
  writeFileSync(program, HOST_PROGRAM);
  writeFileSync(launcher, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(program)} ${JSON.stringify(stateFile)} ${JSON.stringify(logFile)}\n`);
  chmodSync(launcher, 0o755);
  writeFileSync(logFile, '');

  const bridge = {
    set(state: Partial<BridgeState>) {
      const current = JSON.parse(readFileSync(stateFile, 'utf8')) as BridgeState;
      writeFileSync(stateFile, JSON.stringify({ ...current, ...state }));
    },
    get: (): BridgeState => JSON.parse(readFileSync(stateFile, 'utf8')),
    requests: (): LoggedRequest[] =>
      readFileSync(logFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
    clearLog: () => writeFileSync(logFile, ''),
    /** Tarayıcı profilinin native messaging kaydı: Chrome bu adı isteyen eklenti için köprüyü başlatır. */
    register(profile: string) {
      const hosts = path.join(profile, 'NativeMessagingHosts');
      mkdirSync(hosts, { recursive: true });
      writeFileSync(
        path.join(hosts, 'com.codeyzer.pass.json'),
        JSON.stringify({
          name: 'com.codeyzer.pass',
          description: 'Codeyzer Pass test köprüsü',
          path: launcher,
          type: 'stdio',
          allowed_origins: [`chrome-extension://${extensionId}/`],
        }),
      );
      appendFileSync(logFile, '');
    },
  };
  writeFileSync(stateFile, JSON.stringify(initial));
  return bridge;
}
