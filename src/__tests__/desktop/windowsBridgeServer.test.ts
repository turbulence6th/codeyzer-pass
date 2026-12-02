// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { helperReply, readHelperFrames } from '../../../desktop/src/windows/bridgeServer';

/**
 * Windows'ta köprünün sunucusu yardımcı programdır (inceleme bulgusu H23): uygulama onunla standart giriş ve çıkıştan
 * ikili çerçevelerle konuşur. Gerçek yardımcıyla deneme windowsBridgeHelper.test.ts'te (yalnız Windows).
 */
describe('köprü yardımcısıyla protokol', () => {
  const frame = (connection: number, body: string) => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(connection, 0);
    header.writeUInt32BE(Buffer.byteLength(body), 4);
    return Buffer.concat([header, Buffer.from(body)]);
  };

  it('tam çerçeveler okunur, yarım kalan bir sonraki parçayı bekler', () => {
    const stream = Buffer.concat([frame(0, ''), frame(7, '{"a":1}'), frame(8, '{"b":2}')]);
    const first = readHelperFrames(stream.subarray(0, stream.length - 3));
    expect(first.frames.map((f) => [f.connection, f.body.toString()])).toEqual([
      [0, ''],
      [7, '{"a":1}'],
    ]);
    const second = readHelperFrames(Buffer.concat([first.rest, stream.subarray(stream.length - 3)]));
    expect(second.frames.map((f) => [f.connection, f.body.toString()])).toEqual([[8, '{"b":2}']]);
    expect(second.rest.length).toBe(0);
  });

  it('sınırı aşan istek uzunluğu akışı bozuk sayar (bellek ayrılmaz)', () => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(3, 0);
    header.writeUInt32BE(64 * 1024 + 1, 4);
    expect(() => readHelperFrames(header)).toThrow(/sınırı aşan/);
  });

  it('cevap çerçevesiyle gider; cevapsız kapatma uzunluk 0xFFFFFFFF', () => {
    const reply = Buffer.from([0, 0, 0, 2, 0x7b, 0x7d]);
    expect(helperReply(9, reply)).toEqual(Buffer.concat([Buffer.from([0, 0, 0, 9, 0, 0, 0, 6]), reply]));
    expect(helperReply(9, null)).toEqual(Buffer.from([0, 0, 0, 9, 0xff, 0xff, 0xff, 0xff]));
  });
});
