// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '../../core/crypto/DeviceIdentity';
import { sealEnvelope } from '../../core/crypto/envelope';
import { PeerDiscovery } from '../../core/discovery';
import { base64UrlToBytes, utf8ToBytes } from '../../core/encoding';
import { JoinerCode, PairingSession, parseJoinerCode } from '../../core/pairing';
import { testVerisi } from '../testVerisi';

/**
 * Mac'in ağ ve iCloud yardımcısının kabul ettiği adlar (inceleme bulgusu H20; test-verileri/adlar/adlar.json, örnekler
 * node:crypto ile bağımsız üretildi): çekirdek bu biçimleri üretir, yardımcı başkasını reddeder (Swift tarafı:
 * apple/Tests/CodeyzerBulutTests/PostaAdlariTests.swift, apple/Tests/CodeyzerAgTests/PeerNamesTests.swift). Çekirdeğin
 * biçimi değişirse bu test düşer: dosya ve yardımcının denetimi birlikte güncellenir.
 */
interface Rule {
  key: string;
  value: string;
}
interface Advertisement {
  name: string;
  instanceName: string;
  txt: Record<string, string>;
}
interface Names {
  deviceId: {
    pattern: string;
    valid: Array<{ ecdhPublicKey: string; signingPublicKey: string; deviceId: string }>;
    invalid: Array<{ name: string; value: string }>;
  };
  letterId: { pattern: string; valid: string[]; invalid: Array<{ name: string; value: string }> };
  advertisement: { instanceName: string; txt: Rule[]; required: string[]; valid: Advertisement[]; invalid: Advertisement[] };
}

const names = testVerisi<Names>('adlar/adlar.json');
const deviceIdPattern = new RegExp(names.deviceId.pattern);
const letterIdPattern = new RegExp(names.letterId.pattern);

/** İlan dosyanın kuralına uyuyor mu: örnek adı, zorunlu alanlar, her alanın adı ve değeri. */
function fits({ instanceName, txt }: { instanceName: string; txt: Record<string, string> }): boolean {
  const { advertisement } = names;
  if (!new RegExp(advertisement.instanceName).test(instanceName)) return false;
  if (!advertisement.required.every((key) => key in txt)) return false;
  return Object.entries(txt).every(([key, value]) =>
    advertisement.txt.some((rule) => new RegExp(rule.key).test(key) && new RegExp(rule.value).test(value))
  );
}

async function device(name: string) {
  return (await DeviceIdentity.create(name, 'macos')).identity;
}

describe('yardımcının kabul ettiği adlar (ortak örnekler)', () => {
  it.each(names.deviceId.valid)('cihaz kimliği iki açık anahtardan çekirdekteki gibi hesaplanır: $deviceId', async (example) => {
    const id = await DeviceIdentity.computeDeviceId(base64UrlToBytes(example.ecdhPublicKey), base64UrlToBytes(example.signingPublicKey));
    expect(id).toBe(example.deviceId);
    expect(example.deviceId).toMatch(deviceIdPattern);
  });

  it('örneklerde cihaz kimliğinin son karakterinin dört değeri de var', () => {
    expect(new Set(names.deviceId.valid.map(({ deviceId }) => deviceId.at(-1)))).toEqual(new Set(['A', 'Q', 'g', 'w']));
  });

  it.each(names.deviceId.invalid)('bozuk cihaz kimliği kurala uymaz: $name', ({ value }) => {
    expect(value).not.toMatch(deviceIdPattern);
  });

  it('çekirdeğin ürettiği cihaz kimlikleri kurala uyar', async () => {
    for (let i = 0; i < 12; i++) expect((await device(`Cihaz ${i}`)).deviceId).toMatch(deviceIdPattern);
  });

  it.each(names.letterId.valid)('mektup kimliği 65 baytlık sıkıştırılmamış nokta: %s', (value) => {
    const bytes = base64UrlToBytes(value);
    expect([bytes.length, bytes[0]]).toEqual([65, 4]);
    expect(value).toMatch(letterIdPattern);
  });

  it.each(names.letterId.invalid)('bozuk mektup kimliği kurala uymaz: $name', ({ value }) => {
    expect(value).not.toMatch(letterIdPattern);
  });

  it('çekirdeğin mühürlediği zarfın geçici anahtarı (mektup kimliği) kurala uyar', async () => {
    const sender = await device('Mac');
    const recipient = await device('iPhone');
    for (let i = 0; i < 12; i++) {
      const envelope = await sealEnvelope(sender, recipient.publicInfo, utf8ToBytes(`mektup ${i}`));
      expect(envelope.epk).toMatch(letterIdPattern);
    }
  });

  it.each(names.advertisement.valid)('ilan kurala uyar: $name', (example) => {
    expect(fits(example)).toBe(true);
  });

  it.each(names.advertisement.invalid)('bozuk ilan kurala uymaz: $name', (example) => {
    expect(fits(example)).toBe(false);
  });

  it('çekirdeğin ilanı kurala uyar: eşsiz, birkaç eşle ve iki etiket grubu dolduran eşlerle', async () => {
    const self = await device('Mac');
    const peers = await Promise.all(Array.from({ length: 25 }, (_, i) => device(`Eş ${i}`)));
    for (const count of [0, 3, 25]) {
      const discovery = PeerDiscovery.forIdentity(self, () => peers.slice(0, count).map((peer) => peer.publicInfo));
      const advertisement = await discovery.advertisement();
      expect(fits(advertisement), JSON.stringify(advertisement)).toBe(true);
    }
  });

  it('eşleştirme süresince ilan iki yönde de kurala uyar (davet etiketi, ters yönde şifreli açık bilgi)', async () => {
    const self = await device('Deniz’in MacBook Pro’su, çalışma odasındaki uzun adlı bilgisayar');
    const advertisement = await PeerDiscovery.forIdentity(self, () => []).advertisement();
    const invite = await PairingSession.create(self).advertisementTxt();
    expect(fits({ ...advertisement, txt: { ...advertisement.txt, ...invite } })).toBe(true);
    // Ters yön: yeni cihazın QR'ını okuyan, kasası açık cihazın ilanı
    const joiner = JoinerCode.create(await device('Windows'));
    const reverse = await PairingSession.forJoiner(self, await parseJoinerCode(joiner.qrPayload)).advertisementTxt();
    expect(Object.keys(reverse)).toEqual(expect.arrayContaining(['p', 'o0']));
    expect(fits({ ...advertisement, txt: { ...advertisement.txt, ...reverse } })).toBe(true);
  });
});
