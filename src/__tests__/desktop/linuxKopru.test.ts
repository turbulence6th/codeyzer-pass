// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeFrame, readFrame } from '../../../desktop/src/framing';

/**
 * Linux'un Chrome köprüsü (desktop/linux/kopru.c; CHROME_EKLENTISI.md 6.3, 6.8): gerçek süreçte, yalnız Linux'ta ve C
 * derleyicisiyle. Köprü testin sahte tarayıcısını da tarayıcı sayacak şekilde derlenir (DENEME_TARAYICI): sahte tarayıcı
 * Chrome gibi iki boru açıp köprüyü çocuğu olarak başlatır ve standart girişiyle çıkışını o borulara aktarır. Setgid
 * kurulum ve uygulamanın grup denetimi pakette denenir (MASAUSTU_LINUX.md 7.10).
 */
const ROOT = path.join(__dirname, '..', '..', '..');
const LINUX = process.platform === 'linux' && spawnSync('cc', ['--version']).status === 0;
const ORIGIN = 'chrome-extension://dbbjgbbdbfjpckknlppoalklnmkohhln/';

/**
 * Sahte tarayıcı: tarayici <kip> <köprü> <soket> <köken>. Kip "boru": Chrome gibi; "dosya": köprünün girişi tarayıcının
 * borusu değil (/dev/null), başlatıcı betiği değiştiren bir programın yönlendirmesi gibi.
 */
const BROWSER = `#define _GNU_SOURCE
#include <fcntl.h>
#include <poll.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
int main(int argc, char **argv) {
  int input[2], output[2];
  if (argc < 5 || pipe2(input, O_CLOEXEC) || pipe2(output, O_CLOEXEC)) return 2;
  pid_t child = fork();
  if (child == 0) {
    if (strcmp(argv[1], "dosya") == 0) dup2(open("/dev/null", O_RDONLY), 0); else dup2(input[0], 0);
    dup2(output[1], 1);
    execl(argv[2], argv[2], argv[3], argv[4], (char *)NULL);
    _exit(3);
  }
  close(input[0]);
  close(output[1]);
  struct pollfd fds[2] = {{.fd = 0, .events = POLLIN}, {.fd = output[0], .events = POLLIN}};
  char buffer[65536];
  for (;;) {
    if (poll(fds, 2, -1) < 0) return 2;
    if (fds[0].revents) {
      ssize_t n = read(0, buffer, sizeof buffer);
      if (n <= 0) { close(input[1]); fds[0].fd = -1; } else if (write(input[1], buffer, n) != n) return 2;
    }
    if (fds[1].revents) {
      ssize_t n = read(output[0], buffer, sizeof buffer);
      if (n <= 0) break;
      if (write(1, buffer, n) != n) return 2;
    }
  }
  int status;
  waitpid(child, &status, 0);
  return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}
`;

/** Chrome'un çerçevesi: 4 bayt little-endian uzunluk + JSON. */
function chromeFrame(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}

interface Run {
  status: number | null;
  replies: unknown[];
}

/**
 * Programı çalıştırır ve girişe verilenleri yazar. Beklenen sayıda cevap gelince girişi kapatır (Chrome da cevapları
 * beklerken girişi açık tutar; giriş kapanınca köprü biter); hiç cevap beklenmiyorsa hemen. Sahte tarayıcı girişi
 * kapanınca köprünün borusunu bırakır: köprü o an açılıyorsa boruyu tarayıcının elinde bulamaz.
 */
function run(program: string, args: string[], input: Buffer, expected = 0): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    let output = Buffer.alloc(0);
    const replies: unknown[] = [];
    child.stdout.on('data', (chunk: Buffer) => {
      output = Buffer.concat([output, chunk]);
      while (output.length >= 4 && output.length >= 4 + output.readUInt32LE(0)) {
        const length = output.readUInt32LE(0);
        replies.push(JSON.parse(output.subarray(4, 4 + length).toString('utf8')));
        output = output.subarray(4 + length);
      }
      if (replies.length >= expected) child.stdin.end();
    });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, replies }));
    child.stdin.on('error', () => undefined);
    child.stdin.write(input);
    if (expected === 0) child.stdin.end();
  });
}

describe.skipIf(!LINUX)('Linux köprüsü gerçek süreçte', () => {
  let dir: string;
  let bridge: string;
  let browser: string;
  let socketPath: string;
  let server: Server;
  const received: unknown[] = [];

  beforeAll(async () => {
    dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'codeyzer-kopru-')));
    browser = path.join(dir, 'tarayici');
    writeFileSync(path.join(dir, 'tarayici.c'), BROWSER);
    const compile = (args: string[]) => {
      const compiled = spawnSync('cc', ['-O2', '-Wall', '-Wextra', '-Werror', ...args], { encoding: 'utf8' });
      expect(compiled.stderr).toBe('');
      expect(compiled.status).toBe(0);
    };
    compile(['-std=c11', '-o', browser, path.join(dir, 'tarayici.c')]);
    bridge = path.join(dir, 'kopru');
    compile(['-std=c11', '-pthread', `-DDENEME_TARAYICI="${browser}"`, '-o', bridge, path.join(ROOT, 'desktop/linux/kopru.c')]);

    socketPath = path.join(dir, 'eklenti.sock');
    server = createServer((socket) => {
      socket.on('error', () => undefined);
      readFrame(socket).then((message) => {
        received.push(message);
        socket.end(encodeFrame({ result: 'tamam' }));
      });
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  });

  afterAll(() => {
    server?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("isteği kökenle uygulamaya taşımalı, cevaba isteğin kimliğini geri koymalı", async () => {
    received.length = 0;
    const message = { id: 7, client: { id: 'istemci', key: 'anahtar' }, request: { type: 'durum' } };

    const result = await run(browser, ['boru', bridge, socketPath, ORIGIN], chromeFrame(message), 1);

    expect(received).toEqual([{ ...message, origin: ORIGIN }]);
    expect(result.replies).toEqual([{ result: 'tamam', id: 7 }]);
    expect(result.status).toBe(0);
  });

  it('mesajdaki köken yerine Chrome’un verdiği köken geçmeli', async () => {
    received.length = 0;

    await run(browser, ['boru', bridge, socketPath, ORIGIN], chromeFrame({ id: 1, origin: 'chrome-extension://sahte/', request: {} }), 1);

    // Sona eklenen üye kazanır: uygulama JSON.parse ile sonuncuyu okur
    expect(received).toEqual([{ id: 1, origin: ORIGIN, request: {} }]);
  });

  it('art arda gelen istekler ayrı ayrı cevaplanmalı', async () => {
    const result = await run(
      browser,
      ['boru', bridge, socketPath, ORIGIN],
      Buffer.concat([chromeFrame({ id: 'a', request: {} }), chromeFrame({ id: 'b', request: {} })]),
      2,
    );

    expect(result.replies).toHaveLength(2);
    expect(result.replies).toEqual(expect.arrayContaining([{ result: 'tamam', id: 'a' }, { result: 'tamam', id: 'b' }]));
  });

  it('uygulama çalışmıyorsa eklentiye bunu söylemeli', async () => {
    const result = await run(browser, ['boru', bridge, path.join(dir, 'yok.sock'), ORIGIN], chromeFrame({ id: 3, request: {} }), 1);

    expect(result.replies).toEqual([{ error: 'Masaüstü uygulaması çalışmıyor.', id: 3 }]);
  });

  it('çok büyük istekte durmalı', async () => {
    const header = Buffer.alloc(4);
    header.writeUInt32LE(64 * 1024 + 1);

    // Giriş açık kalır (Chrome gibi): köprü kendisi durmalı
    const result = await run(browser, ['boru', bridge, socketPath, ORIGIN], header, Infinity);

    expect(result.status).toBe(1);
    expect(result.replies).toEqual([]);
  });

  it('tarayıcı olmayan bir program başlatırsa açılmamalı', async () => {
    received.length = 0;

    const result = await run(bridge, [socketPath, ORIGIN], chromeFrame({ id: 4, request: {} }));

    expect(result.status).toBe(78);
    expect(received).toEqual([]);
  });

  it('girişi tarayıcının borusu değilse (başlatıcı yönlendirmiş) açılmamalı', async () => {
    received.length = 0;

    const result = await run(browser, ['dosya', bridge, socketPath, ORIGIN], chromeFrame({ id: 5, request: {} }));

    expect(result.status).toBe(78);
    expect(received).toEqual([]);
  });
});
