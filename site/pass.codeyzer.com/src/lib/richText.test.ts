import { describe, expect, it } from 'vitest';
import { parseRich, plainText, richShape } from './richText';

describe('satır içi biçim', () => {
  it('kalın, kod ve bağlantıyı ayırır; düz metni korur', () => {
    expect(parseRich('Önce **kalın**, sonra `kod` ve [bağlantı](/tr/gizlilik/).')).toEqual([
      { kind: 'text', text: 'Önce ' },
      { kind: 'bold', text: 'kalın' },
      { kind: 'text', text: ', sonra ' },
      { kind: 'code', text: 'kod' },
      { kind: 'text', text: ' ve ' },
      { kind: 'link', text: 'bağlantı', href: '/tr/gizlilik/' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('biçim iskeleti ve düz metin', () => {
    const text = '**A** [b]({privacyPath}) `c`';
    expect(richShape(text)).toEqual(['bold', 'link:{privacyPath}', 'code']);
    expect(plainText(text)).toBe('A b c');
  });

  it('e-posta bağlantısının adresi sorgusuyla birlikte alınır', () => {
    const [link] = parseRich('[support@codeyzer.com](mailto:support@codeyzer.com?subject=Codeyzer%20Pass)');
    expect(link).toEqual({
      kind: 'link',
      text: 'support@codeyzer.com',
      href: 'mailto:support@codeyzer.com?subject=Codeyzer%20Pass',
    });
  });
});
