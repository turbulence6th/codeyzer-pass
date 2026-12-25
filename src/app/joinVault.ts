import {
  createPairingHello,
  createPairingRequest,
  createPairingReveal,
  isPostFrame,
  joinerSafetyCode,
  matchesPairingAdvertisement,
  openPairingHelloReply,
  openPairingRevealAck,
  PairingError,
  PairingFaultError,
} from '../core';
import type {
  DeviceIdentity,
  DevicePublicInfo,
  JoinerCode,
  PairingHello,
  PairingInvitation,
  PairingReply,
  SealedEnvelope,
  SyncEngine,
} from '../core';
import type { PeerEndpoint, PeerMessage, PeerNetworkService } from '../services/peerNetwork/PeerNetworkService';
import type { MsgId } from '../i18n';

const SEARCH_TIMEOUT_MS = 60_000;

export interface JoinVaultOptions {
  network: PeerNetworkService;
  identity: DeviceIdentity;
  /** Bellek içi depolarla açılmış olmalı: başarısız olursa diske bir şey yazılmamış olur. */
  engine: SyncEngine;
  invitation: PairingInvitation;
  /**
   * Aşama ve gösterilecek güvenlik kodu. Klasik eşleşmede kod QR okununca bellidir; taahhütlü eşleşmede (QR anahtar özeti
   * taşıyor, 3.14) QR sahibinin cevabı gelince (waiting).
   */
  onStage(stage: 'searching' | 'waiting', code?: string): void;
  signal?: AbortSignal;
  searchTimeoutMs?: number;
}

/**
 * Yeni cihaz tarafı: QR'daki cihaza güvenir, onu ağda sırdan türeyen etiketle bulur (IP girmeden),
 * eşleştirme isteğini gönderir ve QR sahibi onaylayınca gelen ilk eşitleme turunu tamamlar. QR kuantuma dayanıklı
 * anahtarların özetini taşıyorsa (AGENTS.md 3.14) önce selam verilir: selam bu cihazın rastgele değerinin taahhüdünü,
 * cevabı QR sahibinin anahtarlarını (QR'daki özete uymayan reddedilir) ve rastgele değerini taşır; güvenlik kodu ancak o
 * zaman bellidir, istek bu cihazın değerini açar. Eşleşme işlemi doğrulanan anahtarları taşır: ilk turun mektupları karma
 * mühürle gider, QR sahibinin ML-DSA imzası denetlenir.
 */
export async function joinVault(options: JoinVaultOptions): Promise<void> {
  const { network, identity, engine, invitation } = options;
  let code: string | undefined;
  if (!invitation.quantum) {
    // QR güvenin kaynağı: ekrandan okunan cihazın anahtarına doğrudan güvenilir
    await engine.pairWith(invitation.device);
    code = await joinerSafetyCode(identity, invitation);
  }

  options.onStage('searching', code);
  const { endpoint } = await findInviter(
    network,
    async (txt) => ((await matchesPairingAdvertisement(invitation, txt)) ? invitation : undefined),
    options.searchTimeoutMs ?? SEARCH_TIMEOUT_MS,
    'Diğer cihaz bulunamadı. İki cihazın aynı ağda olduğundan emin ol.',
    options.signal
  );
  let hello: PairingHello | undefined;
  let reply: PairingReply | undefined;
  if (invitation.quantum) {
    hello = await createPairingHello(identity, invitation);
    const answer = await exchange(network, endpoint, hello.envelope);
    reply = await openPairingHelloReply(identity, invitation, hello, answer && envelopeOf(answer));
    await engine.pairWith(reply.inviter);
    code = await joinerSafetyCode(identity, invitation, hello, reply);
  }

  options.onStage('waiting', code);
  await requestAndSync(options, endpoint, await createPairingRequest(identity, invitation, hello, reply));
}

export interface JoinShowingCodeOptions {
  network: PeerNetworkService;
  identity: DeviceIdentity;
  /** Bellek içi depolarla açılmış olmalı: başarısız olursa diske bir şey yazılmamış olur. */
  engine: SyncEngine;
  code: JoinerCode;
  /**
   * Kodu okuyan cihaz bulundu ve selama cevap verdi: kullanıcı iki ekrandaki güvenlik kodunu (joinerSafetyCode)
   * karşılaştırıp onaylarsa true.
   */
  confirm(inviter: DevicePublicInfo, code: string): Promise<boolean>;
  onStage(stage: 'waiting'): void;
  signal?: AbortSignal;
  /** QR'ın kalan ömrü: o sürede kimse okumazsa kod geçersizdir. */
  searchTimeoutMs: number;
}

/**
 * Ters yön (kamerası olmayan yeni cihaz): QR'ı bu cihaz gösterir, kasası açık cihaz okur ve ilanına açık bilgisini sırla
 * şifreli koyar. Bu cihaz ilanı bulup bilgiyi çözer ve teklif sahibine selam verir: selamın rastgele sayısı güvenlik
 * koduna girer, kasası açık cihaz kodu ancak selam gelince gösterir (inceleme bulgusu H19). Taahhütlü eşleşmede (QR anahtar
 * özeti taşıyor, 3.14) selam bu cihazın değerinin taahhüdünü taşır, cevap teklif sahibinin değerini; bu cihaz değerini
 * ayrı bir iletiyle açar, kasası açık cihaz kodu ancak o zaman gösterir. Anahtar ağdan geldiği için kullanıcı kodu burada
 * onaylar; istek ve eşitleme sonra bugünkü yöndeki gibidir.
 */
export async function joinShowingCode(options: JoinShowingCodeOptions): Promise<void> {
  const { network, identity, engine, code } = options;
  const { endpoint, invitation } = await findInviter(
    network,
    (txt) => code.readAdvertisement(txt),
    options.searchTimeoutMs,
    'Kodun süresi doldu: kod okutulmadı.',
    options.signal
  );
  // Sayı ancak şimdi, teklif sahibinin anahtarı ilanında sabitlendikten sonra üretilir
  const hello = await createPairingHello(identity, invitation);
  const answer = await exchange(network, endpoint, hello.envelope);
  // Teklif sahibinin bilgisi; anahtarlar değiş tokuş ediliyorsa (QR'ı bu cihaz gösterdi, 3.14) QR'ın sırrıyla kanıtlı anahtarlarıyla
  const reply = await openPairingHelloReply(identity, invitation, hello, answer && envelopeOf(answer));
  if (invitation.quantum) {
    // Taahhüt edilen değer açılır: kasası açık cihaz kodu ancak şimdi gösterebilir, kullanıcı onaylamadan önce iki ekranda görür
    const ack = await exchange(network, endpoint, await createPairingReveal(identity, invitation, hello, reply));
    await openPairingRevealAck(identity, invitation, hello, reply, ack && envelopeOf(ack));
  }
  const shown = await joinerSafetyCode(identity, invitation, hello, reply);
  if (options.signal?.aborted) {
    throw new PairingError('Bağlantı iptal edildi.');
  }
  if (!(await options.confirm(reply.inviter, shown))) {
    throw new PairingError('Eşleşme reddedildi.');
  }
  if (options.signal?.aborted) {
    throw new PairingError('Bağlantı iptal edildi.');
  }
  await engine.pairWith(reply.inviter);

  options.onStage('waiting');
  await requestAndSync(options, endpoint, await createPairingRequest(identity, invitation, hello, reply));
}

/** İsteği gönderir; diğer cihaz onaylayınca gelen ilk eşitleme turu bu cihazın sürdürmesiyle tamamlanır. */
async function requestAndSync(
  { network, engine }: { network: PeerNetworkService; engine: SyncEngine },
  endpoint: PeerEndpoint,
  request: SealedEnvelope
): Promise<void> {
  const reply = await exchange(network, endpoint, request);
  if (!reply) {
    throw new PairingError('Diğer cihaz eşleşmeyi onaylamadı.');
  }
  let outgoing: SealedEnvelope | null = await engine.receive(envelopeOf(reply));
  while (outgoing) {
    const next = await exchange(network, endpoint, outgoing);
    outgoing = next ? await engine.receive(envelopeOf(next)) : null;
  }
}

/** Ağ katmanının hatası (bağlantı kurulamadı, zaman aşımı) teknik ayrıntıdır: kullanıcı sebebi görür (inceleme bulgusu A7). */
async function exchange(network: PeerNetworkService, endpoint: PeerEndpoint, envelope: SealedEnvelope): Promise<PeerMessage | null> {
  try {
    return await network.exchange(endpoint, envelope);
  } catch (cause) {
    throw new PairingError('Diğer cihaza ulaşılamadı.', { cause });
  }
}

/** Eşleşme turunda sadece zarf beklenir; posta çerçevesi gelirse tur bozulmuştur. */
function envelopeOf(message: PeerMessage): SealedEnvelope {
  if (isPostFrame(message)) {
    throw new PairingFaultError('Diğer cihazdan beklenmeyen bir cevap geldi.');
  }
  return message;
}

function findInviter(
  network: PeerNetworkService,
  match: (txt: Record<string, string>) => Promise<PairingInvitation | undefined>,
  timeoutMs: number,
  timeoutMessage: MsgId,
  signal?: AbortSignal
): Promise<{ endpoint: PeerEndpoint; invitation: PairingInvitation }> {
  return new Promise((resolve, reject) => {
    let stopBrowsing: (() => void) | undefined;
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopBrowsing?.();
      finish();
    };
    const timer = setTimeout(() => settle(() => reject(new PairingError(timeoutMessage))), timeoutMs);
    signal?.addEventListener('abort', () => settle(() => reject(new PairingError('Bağlantı iptal edildi.'))), {
      once: true,
    });
    network
      .browse(async (endpoint) => {
        const invitation = settled ? undefined : await match(endpoint.txt);
        if (invitation) settle(() => resolve({ endpoint, invitation }));
      })
      .then(
        (stop) => {
          stopBrowsing = stop;
          if (settled) stop();
        },
        (error) => settle(() => reject(error))
      );
  });
}
