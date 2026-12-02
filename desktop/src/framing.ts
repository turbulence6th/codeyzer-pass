import type { Socket } from 'node:net';

/** Çekirdeğin zarf sınırı (16 MB karakter) ve JSON payı. */
export const MAX_FRAME_BYTES = 17 * 1024 * 1024;

/** TCP üzerinde tek mesaj: 4 bayt (büyük endian) uzunluk + UTF-8 JSON. */
export function encodeFrame(value: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  if (body.length > MAX_FRAME_BYTES) {
    throw new Error('Mesaj çok büyük.');
  }
  const header = Buffer.alloc(4);
  header.writeUInt32BE(body.length, 0);
  return Buffer.concat([header, body]);
}

/** Soketten bir mesaj okur; sınırı aşan veya yarım kalan mesaj reddedilir. */
export function readFrame(socket: Socket): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    let expected: number | undefined;

    const finish = (settle: () => void) => {
      socket.off('data', onData);
      socket.off('end', onEnd);
      socket.off('close', onEnd);
      socket.off('error', onError);
      settle();
    };
    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      received += chunk.length;
      if (expected === undefined && received >= 4) {
        expected = Buffer.concat(chunks).readUInt32BE(0);
        if (expected > MAX_FRAME_BYTES) {
          finish(() => reject(new Error('Mesaj çok büyük.')));
          return;
        }
      }
      if (expected !== undefined && received >= 4 + expected) {
        const body = Buffer.concat(chunks).subarray(4, 4 + expected);
        finish(() => {
          try {
            resolve(JSON.parse(body.toString('utf8')));
          } catch {
            reject(new Error('Mesaj okunamadı.'));
          }
        });
      }
    };
    const onEnd = () => finish(() => reject(new Error('Bağlantı erken kapandı.')));
    const onError = (error: Error) => finish(() => reject(error));

    socket.on('data', onData);
    socket.once('end', onEnd);
    socket.once('close', onEnd);
    socket.once('error', onError);
  });
}
