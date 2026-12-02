// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bufferSource } from '../../core/crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, utf8ToBytes } from '../../core/encoding';
import { CODEYZER_AAGUID, createPasskey, ecdsaRawToDer, signPasskey } from '../../core/webauthn';
import type { PasskeyData } from '../../types/Parola';
import { coseToKey, decodeCbor, hex, parseAuthData, sha256, verify, type Cbor } from './webauthnTestHelpers';

// Doğrulayıcının (authenticator) yanıtları sitenin göreceği biçimde, bağımsız bir okuyucuyla denetlenir.

describe('geçiş anahtarı doğrulayıcısı (WebAuthn, ES256)', () => {
  it('kayıt yanıtı: none tasdikli nesne; rpIdHash, bayraklar, sayaç 0, AAGUID, kimlik ve COSE anahtarı; SPKI aynı anahtar', async () => {
    const userHandle = utf8ToBytes('kullanici-42');
    const created = await createPasskey({ rpId: 'webauthn.io', userHandle, userName: 'deniz', userVerified: true, now: 1_700_000_000_000 });

    const attestation = decodeCbor(created.attestationObject) as Map<Cbor, Cbor>;
    expect([...attestation.keys()]).toEqual(['fmt', 'attStmt', 'authData']);
    expect(attestation.get('fmt')).toBe('none');
    expect((attestation.get('attStmt') as Map<Cbor, Cbor>).size).toBe(0);
    expect(attestation.get('authData')).toEqual(created.authenticatorData);

    const auth = parseAuthData(created.authenticatorData);
    expect(auth.rpIdHash).toEqual(await sha256(utf8ToBytes('webauthn.io')));
    // UP, UV, BE (yedeklenebilir), BS (yedekli: eşitlenir), AT
    expect(auth.flags).toBe(0x01 | 0x04 | 0x08 | 0x10 | 0x40);
    expect(auth.counter).toBe(0);
    expect(auth.aaguid).toBe(CODEYZER_AAGUID.replace(/-/g, ''));
    expect(auth.credentialId).toEqual(created.credentialId);
    expect(created.credentialId.length).toBe(16);
    // COSE anahtarı CTAP2'nin kanonik sırasıyla
    expect([...(auth.cose as Map<Cbor, Cbor>).keys()]).toEqual([1, 3, -1, -2, -3]);

    const cose = await coseToKey(auth.cose as Map<Cbor, Cbor>);
    const spki = await crypto.subtle.importKey('spki', bufferSource(created.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
    expect(await crypto.subtle.exportKey('jwk', spki)).toMatchObject(await crypto.subtle.exportKey('jwk', cose));

    expect(created.passkey).toEqual({
      credentialId: bytesToBase64Url(created.credentialId),
      rpId: 'webauthn.io',
      userHandle: bytesToBase64Url(userHandle),
      userName: 'deniz',
      privateKey: expect.any(String),
      createdAt: 1_700_000_000_000,
    });
    // Özel anahtar PKCS#8: WebCrypto, Android ve CryptoKit aynı biçimi okur
    await expect(
      crypto.subtle.importKey('pkcs8', base64UrlToBytes(created.passkey.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
    ).resolves.toBeTruthy();
  });

  it('kullanıcı doğrulanmadıysa UV bayrağı yoktur', async () => {
    const created = await createPasskey({ rpId: 'webauthn.io', userHandle: utf8ToBytes('u'), userName: 'deniz', userVerified: false });
    expect(parseAuthData(created.authenticatorData).flags).toBe(0x01 | 0x08 | 0x10 | 0x40);
    const assertion = await signPasskey(created.passkey, await sha256(utf8ToBytes('{}')), { userVerified: false });
    expect(parseAuthData(assertion.authenticatorData).flags).toBe(0x01 | 0x08 | 0x10);
  });

  it('giriş imzası authenticatorData ‖ clientDataHash üzerine, DER biçiminde; kayıttaki açık anahtarla doğrulanır', async () => {
    const created = await createPasskey({ rpId: 'github.com', userHandle: utf8ToBytes('u'), userName: 'deniz', userVerified: true });
    const key = await coseToKey(parseAuthData(created.authenticatorData).cose as Map<Cbor, Cbor>);
    const clientDataHash = await sha256(utf8ToBytes('{"type":"webauthn.get","challenge":"abc","origin":"https://github.com"}'));
    // İmzalar rastgeledir: r ve s'nin baş biti ve baştaki sıfırlar birçok imzada denenir
    for (let round = 0; round < 40; round++) {
      const assertion = await signPasskey(created.passkey, clientDataHash, { userVerified: true });
      const auth = parseAuthData(assertion.authenticatorData);
      expect(auth.rpIdHash).toEqual(await sha256(utf8ToBytes('github.com')));
      expect(auth.flags).toBe(0x01 | 0x04 | 0x08 | 0x10);
      expect(auth.counter).toBe(0);
      const signed = new Uint8Array([...assertion.authenticatorData, ...clientDataHash]);
      expect(await verify(key, assertion.signature, signed)).toBe(true);
    }
  });

  it("iPhone'da (CryptoKit) oluşturulan anahtarla JS'te imza: kayıttaki PKCS#8 okunur", async () => {
    // swift: P256.Signing.PrivateKey().derRepresentation ve publicKey.x963Representation
    const passkey: PasskeyData = {
      credentialId: 'AAECAwQFBgcICQoLDA0ODw',
      rpId: 'webauthn.io',
      userHandle: 'dQ',
      userName: 'deniz',
      privateKey:
        'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQguxCYcWPzsz-m9U7ab97BhfyCaBATXLDBCF9e2Japn0ahRANCAAQ1ofcDNLNAADdetkQUwLZGEnVMenXmyX86O-EBC5G03B8mm7sqqDU13bEp-j1b5-MqiDAIdzfz9peLd35DgzL5',
      createdAt: 1,
    };
    const point = base64UrlToBytes('BDWh9wM0s0AAN162RBTAtkYSdUx6debJfzo74QELkbTcHyabuyqoNTXdsSn6PVvn4yqIMAh3N_P2l4t3fkODMvk');
    const publicKey = await crypto.subtle.importKey('raw', point, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const clientDataHash = await sha256(utf8ToBytes('istemci'));
    const assertion = await signPasskey(passkey, clientDataHash, { userVerified: true });
    expect(await verify(publicKey, assertion.signature, new Uint8Array([...assertion.authenticatorData, ...clientDataHash]))).toBe(true);
  });

  it('bozuk özel anahtar imzalamaz', async () => {
    const passkey: PasskeyData = { credentialId: 'AA', rpId: 'a.com', userHandle: 'dQ', userName: '', privateKey: 'bozuk', createdAt: 1 };
    await expect(signPasskey(passkey, new Uint8Array(32), { userVerified: true })).rejects.toThrow();
  });

  it("DER: baş biti 1 olan sayıya 0 eklenir, baştaki sıfırlar atılır", () => {
    const r = new Uint8Array(32).fill(0x80);
    const s = new Uint8Array(32);
    s[30] = 0x01;
    s[31] = 0x02;
    expect(hex(ecdsaRawToDer(new Uint8Array([...r, ...s])))).toBe(`3027022100${'80'.repeat(32)}02020102`);
    expect(hex(ecdsaRawToDer(new Uint8Array(64)))).toBe('3006020100020100');
  });
});
