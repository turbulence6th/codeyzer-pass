// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APPLE_TEAM, BRIDGE_IDENTIFIER, ownCodeRequirement } from '../../../desktop/src/codeSignatures';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DEVELOPER_ID = 'certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';

/**
 * Kendi programlarımızın imza gereksinimi (inceleme bulgusu H23): paketli uygulama yalnız Developer ID'yi, geliştirme
 * çalıştırması takımın her Apple sertifikasını (Apple Development dahil) kabul eder.
 */
describe('imza gereksinimleri', () => {
  it('paketli uygulama yalnız takımın Developer ID imzasını kabul eder', () => {
    expect(ownCodeRequirement(BRIDGE_IDENTIFIER, false)).toBe(
      `anchor apple generic and identifier "Codeyzer Pass Bridge" and certificate leaf[subject.OU] = "${APPLE_TEAM}" and ${DEVELOPER_ID}`,
    );
  });

  it('geliştirme çalıştırması takımın geliştirme sertifikasını da kabul eder', () => {
    const requirement = ownCodeRequirement(BRIDGE_IDENTIFIER, true);
    expect(requirement).toBe(`anchor apple generic and identifier "Codeyzer Pass Bridge" and certificate leaf[subject.OU] = "${APPLE_TEAM}"`);
    expect(requirement).not.toContain('1.2.840.113635.100.6.2.6');
  });

  it.runIf(process.platform === 'darwin')('gereksinimler macOS\'un gereksinim diliyle derlenir', () => {
    for (const development of [true, false]) {
      expect(() => execFileSync('csreq', ['-r=' + ownCodeRequirement(BRIDGE_IDENTIFIER, development), '-t'], { stdio: 'pipe' })).not.toThrow();
    }
  });

  it('geliştirme derlemesi köprüyü uygulamanın denetlediği kimlikle imzalar (desktop/derleme/build.mjs)', () => {
    const build = readFileSync(path.join(ROOT, 'desktop', 'derleme', 'build.mjs'), 'utf8');
    expect(build).toContain(`'--identifier', '${BRIDGE_IDENTIFIER}'`);
  });

  it('imzası olmayan tarayıcılar (Chrome for Testing, Chromium) yalnız geliştirme derlemesinin köprüsünde kabul edilir', () => {
    const bridge = readFileSync(path.join(ROOT, 'apple', 'Sources', 'codeyzer-pass-host', 'main.swift'), 'utf8');
    const development = /#if GELISTIRME([\s\S]*?)#endif/.exec(bridge)?.[1] ?? '';
    const production = bridge.replace(/#if GELISTIRME[\s\S]*?#endif/, '');
    for (const unsigned of ['Google Chrome for Testing', 'org.chromium.Chromium']) {
      expect(development).toContain(unsigned);
      expect(production).not.toContain(unsigned);
    }
  });
});
