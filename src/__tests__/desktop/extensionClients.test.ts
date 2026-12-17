// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ExtensionClients } from '../../../desktop/src/extensionClients';
import { isExtensionClient, pairingCode } from '../../services/desktopLink/protocol';

const klasorler: string[] = [];

function depo() {
  const klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-istemci-'));
  klasorler.push(klasor);
  const dosya = path.join(klasor, 'eklenti-baglantilari.json');
  return { dosya, istemciler: new ExtensionClients(dosya) };
}

const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };

afterEach(() => {
  klasorler.splice(0).forEach((klasor) => rmSync(klasor, { recursive: true, force: true }));
});

describe('Onaylı tarayıcılar', () => {
  it('onaylanan istemci doğru anahtarla tanınmalı, yanlış anahtarla tanınmamalı', async () => {
    const { istemciler } = depo();
    expect(await istemciler.isApproved(chrome)).toBe(false);

    await istemciler.approve(chrome);
    expect(await istemciler.isApproved(chrome)).toBe(true);
    expect(await istemciler.isApproved({ ...chrome, key: 'b'.repeat(43) })).toBe(false);
    expect(await istemciler.isApproved({ ...chrome, id: '00000000-0000-4000-8000-000000000000' })).toBe(false);
  });

  it('dosyaya anahtarın kendisi değil özeti yazılmalı; yeniden açılınca onay sürmeli', async () => {
    const { dosya, istemciler } = depo();
    await istemciler.approve(chrome);

    expect(readFileSync(dosya, 'utf8')).not.toContain(chrome.key);
    expect(await new ExtensionClients(dosya).isApproved(chrome)).toBe(true);
  });

  const brave = { ...chrome, id: '11111111-1111-4111-8111-111111111111', key: 'c'.repeat(43), name: 'Brave' };

  it('liste her tarayıcıyı adı ve onay zamanıyla, en yenisi önce vermeli; anahtarın özeti listeye girmemeli', async () => {
    const { istemciler } = depo();
    await istemciler.approve(chrome);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await istemciler.approve(brave);

    const liste = await istemciler.list();
    expect(liste.map((istemci) => istemci.name)).toEqual(['Brave', 'Chrome']);
    expect(liste[0].approvedAt).toBeGreaterThan(liste[1].approvedAt);
    expect(Object.keys(liste[0]).sort()).toEqual(['approvedAt', 'id', 'name']);
  });

  it('tek tarayıcı kaldırılınca yalnız onun onayı kalkmalı, dosyaya da yazılmalı', async () => {
    const { dosya, istemciler } = depo();
    await istemciler.approve(chrome);
    await istemciler.approve(brave);

    await istemciler.remove(chrome.id);
    expect(await istemciler.isApproved(chrome)).toBe(false);
    expect(await istemciler.isApproved(brave)).toBe(true);
    expect((await new ExtensionClients(dosya).list()).map((istemci) => istemci.id)).toEqual([brave.id]);

    // Bilinmeyen ya da metin olmayan kimlik bir şey değiştirmez
    await istemciler.remove('00000000-0000-4000-8000-000000000000');
    await istemciler.remove({ id: brave.id });
    expect(await istemciler.isApproved(brave)).toBe(true);
  });

  it('kasa silinince bütün onaylar kalkmalı', async () => {
    const { istemciler } = depo();
    await istemciler.approve(chrome);
    await istemciler.approve(brave);

    await istemciler.clear();
    expect(await istemciler.list()).toEqual([]);
    expect(await istemciler.isApproved(chrome)).toBe(false);
  });

  it('bozuk dosya kimseyi onaylı saymamalı', async () => {
    const { dosya } = depo();
    writeFileSync(dosya, '{bozuk');
    expect(await new ExtensionClients(dosya).isApproved(chrome)).toBe(false);
  });
});

describe('Eklenti eşleştirme kodu', () => {
  it('aynı anahtar için hep aynı 6 haneli kod, farklı anahtar için farklı kod üretmeli', async () => {
    const kod = await pairingCode(chrome.key);
    expect(kod).toMatch(/^\d{6}$/);
    expect(await pairingCode(chrome.key)).toBe(kod);
    expect(await pairingCode('b'.repeat(43))).not.toBe(kod);
  });

  it('istemci kimliği sözleşmeye uymalı', () => {
    expect(isExtensionClient(chrome)).toBe(true);
    expect(isExtensionClient({ ...chrome, key: 'kisa' })).toBe(false);
    expect(isExtensionClient({ ...chrome, id: 'uuid-degil' })).toBe(false);
    expect(isExtensionClient({ ...chrome, name: '' })).toBe(false);
    expect(isExtensionClient(null)).toBe(false);
  });
});
