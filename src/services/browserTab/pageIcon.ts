import { encodeIcon } from '../siteIcon/encodeIcon';

/** Chrome simgesini bilmediği sayfaya genel dünya simgesi verir; onu ayırmak için olmayan bir sayfanınki sorulur. */
const UNKNOWN_PAGE = 'https://codeyzer-pass.invalid/';

/**
 * Sayfanın simgesi, Chrome'un kendi önbelleğinden (MV3 `favicon` izni, `_favicon` adresi): siteye ek istek gitmez,
 * kullanıcı zaten o sayfadadır. Simgeye yeniden çizilir (src/services/siteIcon/encodeIcon.ts). Açılır pencerede ve
 * arka plan çalışanında çalışır.
 */
export async function pageIcon(pageUrl: string): Promise<string | undefined> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.getURL || !/^https?:\/\//i.test(pageUrl)) return undefined;
  try {
    const [page, unknown] = await Promise.all([cached(pageUrl), cached(UNKNOWN_PAGE)]);
    if (!page || (unknown && sameBytes(page.bytes, unknown.bytes))) return undefined;
    return await encodeIcon({ type: page.type, data: base64Of(page.bytes) });
  } catch {
    return undefined;
  }
}

async function cached(pageUrl: string): Promise<{ type: string; bytes: Uint8Array } | undefined> {
  const response = await fetch(chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=64`));
  if (!response.ok) return undefined;
  return { type: response.headers.get('content-type') ?? 'image/png', bytes: new Uint8Array(await response.arrayBuffer()) };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function base64Of(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
