import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Sitenin logosu uygulama simgesinin dış karesiz halidir (Codeyzer Screen'deki kural: "orijinal SVG neyse ona sadık
 * kal"). İşaretin her öğesi simgedekiyle (`public/favicon.svg`) birebir aynı olmalı; düşen yalnız karodur. Simge
 * değişip logo güncellenmezse burası kırmızı yanar.
 */
const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ICON = readFileSync(join(SITE, 'public', 'favicon.svg'), 'utf8');
const LOGO = readFileSync(join(SITE, 'src', 'components', 'Logo.astro'), 'utf8');

/** Şeklin çizimini belirleyen öznitelikler; `fill="none"` simgede kökten miras alınır, karşılaştırmaya girmez. */
const GEOMETRY = ['d', 'x', 'y', 'width', 'height', 'rx', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

function shapes(svg: string) {
  return [...svg.matchAll(/<(path|rect)\b([^>]*?)\/?>/g)].map(([, tag, attrs]) => {
    const all = Object.fromEntries([...(attrs ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
    const kept = Object.fromEntries(GEOMETRY.filter((name) => name in all && !(name === 'fill' && all[name] === 'none')).map((name) => [name, all[name]]));
    return { tag, ...kept };
  });
}

describe('logo', () => {
  it('simgenin karosu düşmüş hali: kalan her öğe simgedekiyle aynı', () => {
    const icon = shapes(ICON);
    const tile = icon[0];
    expect(tile).toMatchObject({ tag: 'rect', width: '64', height: '64' });
    expect(shapes(LOGO)).toEqual(icon.slice(1));
  });
});
