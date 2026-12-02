// @vitest-environment node
import { connect, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvelopeServer, IncomingSlots } from '../../../desktop/src/envelopeServer';
import { encodeFrame, readFrame } from '../../../desktop/src/framing';
import type { SealedEnvelope } from '../../core/types';

const kapanacak: Array<() => void> = [];

afterEach(() => {
  kapanacak.splice(0).forEach((kapat) => kapat());
});

const ZARF = { v: 1, epk: 'e', sid: 's', ct: 'c' } as unknown as SealedEnvelope;

async function sunucu(onEnvelope: (envelope: SealedEnvelope) => Promise<SealedEnvelope | null>, firstFrameMs: number) {
  const server = new EnvelopeServer(onEnvelope, { firstFrameMs, exchangeMs: 10_000 });
  const port = await server.listen('127.0.0.1');
  kapanacak.push(() => server.close());
  return port;
}

function baglan(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket: Socket = connect(port, '127.0.0.1', () => resolve(socket));
    socket.on('error', reject);
    kapanacak.push(() => socket.destroy());
  });
}

/** Bağlantı kapanana kadar geçen süre (ms). */
function kapanma(socket: Socket): Promise<number> {
  const basla = Date.now();
  return new Promise((resolve) => {
    if (socket.destroyed) return resolve(0);
    socket.once('close', () => resolve(Date.now() - basla));
    socket.resume();
  });
}

describe('Masaüstü gelen bağlantı yuvaları (inceleme bulgusu G8)', () => {
  it('toplam ve adres başına sınır; kapanan bağlantı yuvasını geri verir', () => {
    const yuvalar = new IncomingSlots(5, 2);
    expect([yuvalar.take('a'), yuvalar.take('a'), yuvalar.take('a')]).toEqual([true, true, false]);
    expect([yuvalar.take('b'), yuvalar.take('b'), yuvalar.take('c'), yuvalar.take('d')]).toEqual([true, true, true, false]);
    yuvalar.release('a');
    expect(yuvalar.take('a')).toBe(true);
    // Hiç yuva almamış adres bir şey geri veremez
    yuvalar.release('yok');
    expect(yuvalar.take('d')).toBe(false);
  });
});

describe('Masaüstü gelen zarf alışverişi (inceleme bulgusu G8)', () => {
  it('istek gelince cevap döner; istek zamanında geldiyse cevap ilk çerçeve süresinden uzun sürebilir (eşleştirme onayı)', async () => {
    const port = await sunucu(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return ZARF;
    }, 150);
    const socket = await baglan(port);
    socket.write(encodeFrame(ZARF));
    expect(await readFrame(socket)).toEqual({ envelope: ZARF, failed: false });
  });

  it('isteği işleyemeyen tarafın hatası karşıya gönderilmez', async () => {
    const port = await sunucu(async () => {
      throw new Error('ayrıntı');
    }, 1000);
    const socket = await baglan(port);
    socket.write(encodeFrame(ZARF));
    expect(await readFrame(socket)).toEqual({ envelope: null, failed: true });
  });

  it('boşta duran ve damla damla bayt gönderen bağlantı ilk çerçeve süresinde kapanır', async () => {
    const port = await sunucu(async () => ZARF, 300);
    const bos = await baglan(port);
    const damla = await baglan(port);
    // Uzunluğu söyler, gövdeyi bitirmeden 50 ms'de bir bayt gönderir: boşta süresi hiç dolmaz
    damla.write(encodeFrame({ uzun: 'x'.repeat(1000) }).subarray(0, 10));
    const timer = setInterval(() => damla.writable && damla.write('x'), 50);
    kapanacak.push(() => clearInterval(timer));

    const [bosSure, damlaSure] = await Promise.all([kapanma(bos), kapanma(damla)]);
    expect(bosSure).toBeGreaterThanOrEqual(250);
    expect(bosSure).toBeLessThan(2000);
    expect(damlaSure).toBeLessThan(2000);
  });

  it('tek bir adres en çok dört yuva tutar; beşinci bağlantı hemen kapanır, yuva boşalınca yenisi kabul edilir', async () => {
    const port = await sunucu(async () => ZARF, 3000);
    const dort = await Promise.all([0, 1, 2, 3].map(() => baglan(port)));
    // Sunucu dördünü de kabul etsin (bağlantı olayı sırayla işlenir)
    await new Promise((resolve) => setTimeout(resolve, 100));

    const besinci = await baglan(port);
    expect(await kapanma(besinci)).toBeLessThan(1000);
    expect(dort.every((socket) => !socket.destroyed)).toBe(true);

    dort[0].destroy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const yeni = await baglan(port);
    yeni.write(encodeFrame(ZARF));
    expect(await readFrame(yeni)).toEqual({ envelope: ZARF, failed: false });
  });
});
