// @vitest-environment node
/**
 * Chrome Web Store panel betiğinin belgesi (magaza/chrome-web-store.md): panel tarayıcıdan sürüldüğü için canlıda denenir;
 * burada belgenin betiğin okuyabileceği biçimde olduğu denetlenir (bozulursa betik panele yanlış ya da eksik yazardı).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePanelDoc } from './chromePanel.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DOC = fs.readFileSync(path.join(ROOT, 'magaza/chrome-web-store.md'), 'utf8');

describe('Chrome Web Store panel belgesi', () => {
  const doc = parsePanelDoc(DOC);

  it('mağaza sayfası: iki dilin açıklaması, kategori ve adresler', () => {
    expect(doc.descriptions.tr).toMatch(/^Codeyzer Pass, sunucusu olmayan bir parola yöneticisi/);
    expect(doc.descriptions.en).toMatch(/^Codeyzer Pass is a password manager without a server/);
    for (const text of Object.values(doc.descriptions)) expect(text.length).toBeLessThanOrEqual(16000);
    expect(doc.category).toBe('Gizlilik ve Güvenlik');
    expect(doc.homepage).toBe('https://pass.codeyzer.com/');
    expect(doc.support).toMatch(/^https:\/\/pass\.codeyzer\.com\//);
    expect(doc.privacyUrl).toBe('https://pass.codeyzer.com/en/privacy/');
  });

  it('gizlilik: manifestteki her iznin gerekçesi var, fazlası yok', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8'));
    const permissions = [...manifest.permissions, ...(manifest.optional_permissions ?? [])];
    expect(Object.keys(doc.justifications).sort()).toEqual([...permissions, 'Ana makine izni'].sort());
    for (const text of Object.values(doc.justifications)) expect(text.length).toBeLessThanOrEqual(1000);
    expect(doc.singlePurpose.length).toBeLessThanOrEqual(1000);
  });

  it('veri kullanımı yalnız eklentinin gerçekten işlediği iki tür', () => {
    expect(doc.dataUsage).toEqual(['Kimlik doğrulama bilgileri', 'Web sitesi içeriği']);
  });

  it('eksik alan betiği yazmadan durdurur', () => {
    expect(() => parsePanelDoc(DOC.replace(/### Tek amaç[\s\S]*?```text[\s\S]*?```/, '### Tek amaç\n'))).toThrow(/singlePurpose/);
  });
});
