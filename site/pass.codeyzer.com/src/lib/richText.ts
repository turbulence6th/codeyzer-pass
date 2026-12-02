/**
 * Metinlerde izin verilen satır içi biçim (Screen'deki gibi, tam Markdown değil):
 *
 *   **kalın**        → <strong>
 *   `kod`            → <code>
 *   [etiket](adres)  → <a href="adres">   (adres bir jetondur: `[Gizlilik]({privacyPath})`)
 *
 * Ayrıştırma saf işlevdir; çizim `components/Rich.astro`'da, diller arası eşitlik testi `richShape` ile.
 */
export type RichNode =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'bold'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string };

const TOKEN = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^\s)]+)\)/g;

export function parseRich(source: string): readonly RichNode[] {
  const nodes: RichNode[] = [];
  let cursor = 0;
  for (const match of source.matchAll(TOKEN)) {
    const at = match.index;
    if (at > cursor) nodes.push({ kind: 'text', text: source.slice(cursor, at) });
    const [, bold, code, linkText, href] = match;
    if (bold !== undefined) nodes.push({ kind: 'bold', text: bold });
    else if (code !== undefined) nodes.push({ kind: 'code', text: code });
    else if (linkText !== undefined && href !== undefined) nodes.push({ kind: 'link', text: linkText, href });
    cursor = at + match[0].length;
  }
  if (cursor < source.length) nodes.push({ kind: 'text', text: source.slice(cursor) });
  return nodes;
}

/** Metnin biçim iskeleti: diller arası karşılaştırılır (aynı bağlantılar aynı sırada). */
export function richShape(source: string): readonly string[] {
  return parseRich(source)
    .filter((node) => node.kind !== 'text')
    .map((node) => (node.kind === 'link' ? `link:${node.href}` : node.kind));
}

/** Biçim işaretleri sökülmüş düz metin (meta açıklamaları gibi biçimsiz yerler için). */
export function plainText(source: string): string {
  return parseRich(source)
    .map((node) => node.text)
    .join('');
}
