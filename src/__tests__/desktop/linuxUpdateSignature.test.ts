// @vitest-environment node
import { createHash, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLinuxUpdate, InstallGate, linuxSignatureError, parseSignedChannel, sha512File, signatureValid } from '../../../desktop/src/linux/updateSignature';
import { LINUX_UPDATE_KEYS } from '../../../desktop/src/linux/updateKeys';
import { failureOf } from '../../../desktop/src/updateFlow';
import * as script from '../../../scripts/yayin/linux-imza.mjs';

/**
 * Linux güncellemesinin kendi imzamızla doğrulanması (MASAUSTU_UYGULAMASI.md 7.11). Linux'ta sistem paketin imzasını
 * denetlemez: GitHub hesabı ele geçirilse sahte paket root olarak kurulurdu. Sürüm latest-linux.yml'nin baytlarının Ed25519
 * imzasını taşır; uygulama imzayı koddaki açık anahtarla doğrular, inen dosyanın adı, sürümü ve sha512'si imzalı listede
 * olmalı, sürüm kurulu sürümden yeni olmalı. Testin anahtarı burada üretilir; gerçek özel anahtar depoda değildir.
 */
function keyPair(): { privateKey: KeyObject; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
}

const DEB = Buffer.from('codeyzer-pass 4.0.1 deb paketi');
const RPM = Buffer.from('codeyzer-pass 4.0.1 rpm paketi');
const sha = (bytes: Buffer) => createHash('sha512').update(bytes).digest('base64');

/** electron-builder'ın yazdığı biçimde liste (deb ve rpm aynı listede). */
function channel(version = '4.0.1', files: Array<[string, Buffer]> = [['codeyzer-pass_4.0.1_amd64.deb', DEB], ['codeyzer-pass-4.0.1.x86_64.rpm', RPM]]): Buffer {
  const lines = [`version: ${version}`, 'files:'];
  for (const [url, bytes] of files) lines.push(`  - url: ${url}`, `    sha512: ${sha(bytes)}`, `    size: ${bytes.length}`);
  lines.push(`path: ${files[0]![0]}`, `sha512: ${sha(files[0]![1])}`, "releaseDate: '2026-11-29T10:00:00.000Z'", '');
  return Buffer.from(lines.join('\n'));
}

const owner = keyPair();
const stranger = keyPair();
const signed = channel();
const signature = script.signChannel(signed, owner.privateKey);
const base = {
  channel: signed,
  signature,
  fileName: 'codeyzer-pass_4.0.1_amd64.deb',
  fileSha512: sha(DEB),
  version: '4.0.1',
  currentVersion: '4.0.0',
  keys: [owner.publicKey],
};

describe('imzalı liste', () => {
  it('geçerli imza, listedeki dosya, sürüm ve özet: kurulur (deb ve rpm)', () => {
    expect(checkLinuxUpdate(base)).toEqual({ ok: true });
    expect(checkLinuxUpdate({ ...base, fileName: 'codeyzer-pass-4.0.1.x86_64.rpm', fileSha512: sha(RPM) })).toEqual({ ok: true });
  });

  it('bozuk imza: başka anahtar, değiştirilen liste, bozuk ya da boş imza metni', () => {
    expect(checkLinuxUpdate({ ...base, signature: script.signChannel(signed, stranger.privateKey) })).toEqual({ ok: false, reason: 'imza' });
    const tampered = Buffer.from(signed.toString().replace(sha(DEB), sha(Buffer.from('sahte paket'))));
    expect(checkLinuxUpdate({ ...base, channel: tampered })).toEqual({ ok: false, reason: 'imza' });
    // Satır sonu bile imzayı bozar: imza dosyanın baytlarınadır
    expect(checkLinuxUpdate({ ...base, channel: Buffer.concat([signed, Buffer.from('\n')]) })).toEqual({ ok: false, reason: 'imza' });
    // Bozulan imza: son baytının bir biti değişir (son dört karakteri "AA==" yapmak, son bayt zaten 0'sa imzayı
    // değiştirmezdi: 256'da bir geçerdi)
    const flipped = Buffer.from(signature.trim(), 'base64');
    flipped[flipped.length - 1] ^= 1;
    for (const text of ['', 'AAAA', flipped.toString('base64'), `${signature.trim()}x`]) {
      expect(checkLinuxUpdate({ ...base, signature: text }).ok, text).toBe(false);
    }
  });

  it('listede olmayan dosya', () => {
    expect(checkLinuxUpdate({ ...base, fileName: 'codeyzer-pass_4.0.1_arm64.deb' })).toEqual({ ok: false, reason: 'dosya' });
  });

  it('listede olmayan sürüm: indirilen sürüm başka, ya da kurulu sürümden yeni değil (eski imzalı sürüme inilmez)', () => {
    expect(checkLinuxUpdate({ ...base, version: '4.0.2' })).toEqual({ ok: false, reason: 'surum' });
    expect(checkLinuxUpdate({ ...base, currentVersion: '4.0.1' })).toEqual({ ok: false, reason: 'surum' });
    expect(checkLinuxUpdate({ ...base, currentVersion: '4.1.0' })).toEqual({ ok: false, reason: 'surum' });
  });

  it('özeti tutmayan dosya', () => {
    expect(checkLinuxUpdate({ ...base, fileSha512: sha(Buffer.from('değiştirilmiş paket')) })).toEqual({ ok: false, reason: 'ozet' });
  });

  it('imzalı ama biçimi tutmayan liste', () => {
    const broken = Buffer.from('version: [\n');
    expect(checkLinuxUpdate({ ...base, channel: broken, signature: script.signChannel(broken, owner.privateKey) })).toEqual({ ok: false, reason: 'bicim' });
    expect(parseSignedChannel(signed.toString())).toEqual({
      version: '4.0.1',
      files: [
        { url: 'codeyzer-pass_4.0.1_amd64.deb', sha512: sha(DEB) },
        { url: 'codeyzer-pass-4.0.1.x86_64.rpm', sha512: sha(RPM) },
      ],
    });
  });

  it('reddin hatası akışta imza hatası sayılır', () => {
    expect(failureOf(linuxSignatureError('ozet'))).toBe('signature');
  });
});

describe('kurulum kapısı', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cz-kapi-'));
  const file = path.join(dir, 'codeyzer-pass_4.0.1_amd64.deb');

  it('yalnız onaylanan dosya, baytları onaylandığı andakiyle aynıysa kurulur', () => {
    writeFileSync(file, DEB);
    const gate = new InstallGate();
    expect(gate.allows(file)).toBe(false);
    gate.approve(file, sha512File(file));
    expect(gate.allows(file)).toBe(true);
    expect(gate.allows(path.join(dir, 'baska.deb'))).toBe(false);
    expect(gate.allows(null)).toBe(false);
    // Onaydan sonra değişen dosya (aynı kullanıcının programı ya da bozulma) kurulmaz
    writeFileSync(file, Buffer.from('değiştirildi'));
    expect(gate.allows(file)).toBe(false);
    writeFileSync(file, DEB);
    expect(gate.allows(file)).toBe(true);
    gate.revoke();
    expect(gate.allows(file)).toBe(false);
  });
});

describe('imza betiği (scripts/yayin/linux-imza.mjs)', () => {
  it('betiğin imzası uygulamanın doğrulamasından geçer, başka anahtarınki geçmez', () => {
    expect(signatureValid(signed, signature, [owner.publicKey])).toBe(true);
    expect(script.verifyChannel(signed, signature, [owner.publicKey])).toBe(true);
    expect(signatureValid(signed, signature, [stranger.publicKey])).toBe(false);
    expect(script.verifyChannel(signed, script.signChannel(signed, stranger.privateKey), [owner.publicKey])).toBe(false);
  });

  it('uygulamadaki açık anahtar betiğin okuduğuyla aynı; özel anahtar depoda yok', () => {
    expect(script.codePublicKeys()).toEqual([...LINUX_UPDATE_KEYS]);
    expect(LINUX_UPDATE_KEYS.length).toBeGreaterThan(0);
    for (const key of LINUX_UPDATE_KEYS) expect(key).toMatch(/^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/);
  });

  it('imzalanacak liste gönderilen paketlerle aynı olmalı: eksik dosya ve tutmayan özet bildirilir', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cz-imza-'));
    writeFileSync(path.join(dir, 'latest-linux.yml'), signed);
    writeFileSync(path.join(dir, 'codeyzer-pass_4.0.1_amd64.deb'), DEB);
    expect(script.listedFileProblems(path.join(dir, 'latest-linux.yml')).problems).toEqual(['Listedeki dosya yanında yok: codeyzer-pass-4.0.1.x86_64.rpm']);
    writeFileSync(path.join(dir, 'codeyzer-pass-4.0.1.x86_64.rpm'), Buffer.from('başka'));
    expect(script.listedFileProblems(path.join(dir, 'latest-linux.yml')).problems).toEqual(['sha512 tutmuyor: codeyzer-pass-4.0.1.x86_64.rpm']);
    writeFileSync(path.join(dir, 'codeyzer-pass-4.0.1.x86_64.rpm'), RPM);
    expect(script.listedFileProblems(path.join(dir, 'latest-linux.yml'))).toMatchObject({ version: '4.0.1', problems: [] });
  });

  it('özel anahtar dosyası başkalarına açıksa okunmaz; yeni anahtar 600 izinle ve üstüne yazmadan', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cz-anahtar-'));
    const keyFile = path.join(dir, 'anahtar.pem');
    const publicKey = script.generateKey(keyFile);
    expect(publicKey).toMatch(/^MCowBQYDK2VwAyEA/);
    expect(() => script.generateKey(keyFile)).toThrow();
    expect(script.publicKeyText(script.readPrivateKey(keyFile))).toBe(publicKey);
    chmodSync(keyFile, 0o644);
    expect(() => script.readPrivateKey(keyFile)).toThrow(/600/);
    expect(readFileSync(keyFile, 'utf8')).toContain('PRIVATE KEY');
  });
});
