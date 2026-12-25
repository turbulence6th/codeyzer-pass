// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { browserConnectionRows } from '../../app/browserConnections';

const chrome = { id: 'c1', name: 'Chrome', approvedAt: 1 };

describe('Ayarlar › Tarayıcı bağlantıları', () => {
  it('bağlı tarayıcılar tek tek görünür', () => {
    expect(browserConnectionRows([chrome])).toEqual({ kind: 'clients', clients: [chrome] });
  });

  it('bağlı tarayıcı yokken "Eklentiyi kur"', () => {
    expect(browserConnectionRows([])).toEqual({ kind: 'install' });
  });

  it('liste henüz okunmamışken bir şey göstermez (bağlı tarayıcı varken "Eklentiyi kur" görünüp kaybolmasın)', () => {
    expect(browserConnectionRows(undefined)).toEqual({ kind: 'loading' });
  });
});
