/**
 * Sayfadaki içerik betiğinden eklentinin çerçevelerine (liste: inline.html, kaydetme önerisi: kaydet.html) giden haberler
 * (postMessage; inceleme bulgusu H13). İkisi de tıklatma korumasının parçasıdır (ui.ts):
 * - tasindi: çerçeve yer ya da boy değiştirdi, tıklama kabul etmeden önceki bekleme baştan başlar (overlay.ts izler).
 *   Sayfa da bu haberi gönderebilir; gönderirse sadece beklemeyi uzatır.
 * - klavye: kullanıcı kutuda ↓'a bastı, listeden klavyeyle seçilebilir. anahtar listenin adresindeki gizli değerdir
 *   (hash.ts): sayfa onu bilmez, bu haberi uyduramaz. Uydurabilseydi listeye odak verip kullanıcının sonraki Enter'ını
 *   seçime çevirirdi.
 */
export const FRAME_NOTICE = 'codeyzerPass';

export type FrameNotice = { [FRAME_NOTICE]: 'tasindi' } | { [FRAME_NOTICE]: 'klavye'; anahtar: string };

export function frameNotice(data: unknown): FrameNotice | undefined {
  const notice = data as Record<string, unknown> | null;
  if (notice?.[FRAME_NOTICE] === 'tasindi') return { [FRAME_NOTICE]: 'tasindi' };
  if (notice?.[FRAME_NOTICE] === 'klavye' && typeof notice.anahtar === 'string') return { [FRAME_NOTICE]: 'klavye', anahtar: notice.anahtar };
  return undefined;
}
