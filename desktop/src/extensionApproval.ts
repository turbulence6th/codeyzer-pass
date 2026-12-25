/**
 * Yeni tarayıcının onayı arayüz hazır olmadan gelirse (CHROME_EKLENTISI.md 6.6; 23 Aralık 2026 incelemesi): köprü uygulama
 * açılırken de dinler, karşılama sekmesi `eslestir`'i hemen gönderir. Pencere yüklenmemişken ya da onay işleyicisi
 * (`VaultApp`, açılışta kurar; önceden `ExtensionApprovalDialog`) henüz kurulmamışken cevap "reddedildi" sayılıyor, 30 sn'lik bekleme başlıyordu; kullanıcı bir
 * şey reddetmemişti. İstek bekletilir, kurulunca sorulur; süresinde kurulmazsa "hazır değil" döner (ret değil). Köprü
 * (preload) bunu kullanır: Node modülü almaz.
 */
export const APPROVAL_NOT_READY = 'hazir-degil';

/** Onayın cevabı: onaylandı, reddedildi ya da cevapsız kaldı (false), arayüz henüz soramadı. */
export type ApprovalAnswer = boolean | typeof APPROVAL_NOT_READY;

/** Arayüzün onay cevabı (IPC'den gelen bilinmeyen değer): yalnız `true` onaydır, hazır değil ayrıca tanınır. */
export function approvalAnswerOf(reply: unknown): ApprovalAnswer {
  if (reply === APPROVAL_NOT_READY) return APPROVAL_NOT_READY;
  return reply === true;
}

/**
 * Onayın bittiğini (süresi doldu, ana süreç beklemeyi bıraktı) dinletir: açık onay penceresi kapanır. Önceden pencere eski
 * kodla açık kalıyordu; sonradan "onayla"ya basmak bir şey yapmıyordu (25 Aralık 2026 incelemesi).
 */
export type ApprovalEnded = (listener: () => void) => void;

type ApprovalHandler<A> = (approval: A, ended: ApprovalEnded) => Promise<boolean>;

/** Onay istekleri: soran pencere kuruluysa ona gider, değilse kurulana kadar (en çok waitMs) bekler. */
export class PendingApprovals<A> {
  private handler?: ApprovalHandler<A>;
  private readonly waiting = new Map<string, { approval: A; timer: ReturnType<typeof setTimeout> }>();
  /** Sorulan, henüz cevaplanmamış istekler ve bitince haber verilecekler. */
  private readonly asked = new Map<string, Array<() => void>>();

  constructor(
    private readonly send: (id: string, answer: ApprovalAnswer) => void,
    private readonly waitMs: number
  ) {}

  setHandler(handler: ApprovalHandler<A> | undefined): void {
    this.handler = handler;
    if (!handler) return;
    for (const [id, { approval, timer }] of [...this.waiting]) {
      clearTimeout(timer);
      this.waiting.delete(id);
      this.run(handler, id, approval);
    }
  }

  ask(id: string, approval: A): void {
    if (this.handler) return this.run(this.handler, id, approval);
    const timer = setTimeout(() => {
      this.waiting.delete(id);
      this.send(id, APPROVAL_NOT_READY);
    }, this.waitMs);
    this.waiting.set(id, { approval, timer });
  }

  /** Ana süreç beklemeyi bıraktı: bekleyen istek sorulmaz, açık onay penceresi kapanır, sonra gelen cevap gönderilmez. */
  cancel(id: string): void {
    const waiting = this.waiting.get(id);
    if (waiting) {
      clearTimeout(waiting.timer);
      this.waiting.delete(id);
    }
    const listeners = this.asked.get(id);
    if (!listeners) return;
    this.asked.delete(id);
    for (const listener of listeners) listener();
  }

  private run(handler: ApprovalHandler<A>, id: string, approval: A): void {
    const listeners: Array<() => void> = [];
    this.asked.set(id, listeners);
    const settle = (answer: boolean) => {
      if (this.asked.get(id) !== listeners) return;
      this.asked.delete(id);
      this.send(id, answer);
    };
    handler(approval, (listener) => listeners.push(listener)).then(
      (approved) => settle(approved === true),
      () => settle(false)
    );
  }
}
