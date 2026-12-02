// @vitest-environment node
/**
 * Ortak sürüm dosyasının adresi ve satırları (DUYURU_BILDIRIMLERI.md 17; sözleşme test-verileri/surumler/surumler.json): adres
 * masaüstünün yayın deposundan (desktop/package.json › build.publish) türer, iPhone ve Android eklentileri aynı adresi ve
 * sözleşmedeki satır adlarını taşır. Bir harf kayarsa mobil uygulamalar yeni sürümü hiç görmez, hata da çıkmaz.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const contract = JSON.parse(read('test-verileri/surumler/surumler.json')) as { url: string; keys: Record<string, string>; example: Record<string, string> };

describe('ortak sürüm dosyası', () => {
  it('adres masaüstünün yayın deposundaki son sürümde', () => {
    const publish = (JSON.parse(read('desktop/package.json')) as { build: { publish: { owner: string; repo: string } } }).build.publish;
    expect(contract.url).toBe(`https://github.com/${publish.owner}/${publish.repo}/releases/latest/download/surumler.json`);
  });

  it('iPhone ve Android eklentileri aynı adresi ve sözleşmedeki satırları okur', () => {
    const swift = read('ios/App/App/Plugins/StoreUpdatePlugin.swift');
    const kotlin = read('android/app/src/main/java/com/codeyzer/pass/guncelleme/StoreUpdates.kt');
    expect(swift).toContain(`URL(string: "${contract.url}")`);
    expect(swift).toContain('static let storeKey = "appStore"');
    expect(kotlin).toContain(`const val VERSIONS_URL = "${contract.url}"`);
    expect(kotlin).toContain('"googlePlay",');
    expect(kotlin).toContain('"appGallery",');
    expect(Object.keys(contract.keys).sort()).toEqual(['appGallery', 'appStore', 'googlePlay']);
    expect(Object.keys(contract.example).sort()).toEqual(Object.keys(contract.keys).sort());
  });
});
