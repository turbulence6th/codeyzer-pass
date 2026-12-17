// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bridgeGroup, LINUX_BRIDGE, trustedBridgePeer } from '../../../desktop/src/linux/bridgePeer';

/**
 * Linux'ta Chrome köprüsünün soketine yalnız paketteki setgid köprü bağlanabilir (inceleme bulgusu H23; MASAUSTU_LINUX.md
 * 7.10 › Chrome köprüsü): bağlantının kimlik bilgisindeki etkin grup köprü dosyasının grubu olmalı.
 */
const ROOT = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

const KULLANICI = { uid: 1000, groups: [1000, 27] };
const KOPRU = { uid: 0, gid: 990, mode: 0o102755 };
const KOPRUNUN_BAGLANTISI = { pid: 4242, uid: 1000, gid: 990 };

describe('köprünün grubu', () => {
  it("root'un setgid programının grubu kabul edilmeli", () => {
    expect(bridgeGroup(KOPRU, KULLANICI)).toBe(990);
  });

  it('setgid değilse, sahibi root değilse ya da başkası yazabiliyorsa grup yok sayılmalı', () => {
    expect(bridgeGroup({ ...KOPRU, mode: 0o100755 }, KULLANICI)).toBeUndefined();
    expect(bridgeGroup({ ...KOPRU, uid: 1000 }, KULLANICI)).toBeUndefined();
    expect(bridgeGroup({ ...KOPRU, mode: 0o102775 }, KULLANICI)).toBeUndefined();
    expect(bridgeGroup({ ...KOPRU, mode: 0o102757 }, KULLANICI)).toBeUndefined();
  });

  it("grup root'unsa ya da kullanıcı o gruba üyeyse köprü ayırt edilemez", () => {
    expect(bridgeGroup({ ...KOPRU, gid: 0 }, KULLANICI)).toBeUndefined();
    expect(bridgeGroup({ ...KOPRU, gid: 27 }, KULLANICI)).toBeUndefined();
    expect(bridgeGroup({ ...KOPRU, gid: 1000 }, KULLANICI)).toBeUndefined();
  });
});

describe('sokete bağlanan', () => {
  it('köprünün grubuyla çalışan, bu kullanıcının süreci kabul edilmeli', () => {
    expect(trustedBridgePeer(KOPRUNUN_BAGLANTISI, KOPRU, KULLANICI)).toBe(true);
  });

  it('aynı kullanıcının başka bir programı (kendi grubuyla) reddedilmeli', () => {
    expect(trustedBridgePeer({ ...KOPRUNUN_BAGLANTISI, gid: 1000 }, KOPRU, KULLANICI)).toBe(false);
  });

  it('başka bir kullanıcının köprüsü reddedilmeli', () => {
    expect(trustedBridgePeer({ ...KOPRUNUN_BAGLANTISI, uid: 1001 }, KOPRU, KULLANICI)).toBe(false);
  });

  it('kimlik bilgisi okunamazsa ya da köprü kurulu değilse reddedilmeli', () => {
    expect(trustedBridgePeer(undefined, KOPRU, KULLANICI)).toBe(false);
    expect(trustedBridgePeer(KOPRUNUN_BAGLANTISI, undefined, KULLANICI)).toBe(false);
    expect(trustedBridgePeer(KOPRUNUN_BAGLANTISI, { ...KOPRU, mode: 0o100755 }, KULLANICI)).toBe(false);
  });
});

describe('paket', () => {
  const build = JSON.parse(read('desktop/package.json')).build;

  it('köprü pakette uygulamanın denetlediği yolda, root grubuyla değil kendi grubuyla setgid kurulur', () => {
    const mapping = `out/linux/kopru=${LINUX_BRIDGE}`;
    expect(build.deb.fpm).toContain(mapping);
    expect(build.rpm.fpm).toContain(mapping);
    expect(build.rpm.fpm).toContain(`2755,root,codeyzer-pass:${LINUX_BRIDGE}`);
    for (const fpm of [build.deb.fpm, build.rpm.fpm]) {
      expect(fpm[fpm.indexOf('--before-install') + 1]).toBe('linux/before-install.sh');
    }
    expect(read('desktop/linux/before-install.sh')).toContain('groupadd --system codeyzer-pass');
    const script = read('desktop/linux/after-install.tpl');
    // chgrp setgid işaretini siler: izin gruptan sonra
    const chgrp = script.indexOf(`chgrp codeyzer-pass '${LINUX_BRIDGE}'`);
    expect(chgrp).toBeGreaterThan(0);
    expect(script.indexOf(`chmod 2755 '${LINUX_BRIDGE}'`)).toBeGreaterThan(chgrp);
  });

  it('bağlananın kimliğini okuyan yerel modül paketin kaynaklarında', () => {
    expect(build.linux.extraResources).toContainEqual({ from: 'out/linux/codeyzer-linux.node', to: 'codeyzer-linux.node' });
    const script = read('desktop/derleme/build.mjs');
    expect(script).toContain("path.join(desktop, 'linux', 'kopru.c')");
    expect(script).toContain("path.join(desktop, 'linux', 'kimlik.c')");
  });
});
