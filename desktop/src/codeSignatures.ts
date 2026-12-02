/**
 * Kendi programlarımızın imzası (inceleme bulgusu H23). Chrome köprüsü iki uçta denetlenir: uygulama, soketine bağlananın
 * bizim imzalı köprü programımız olduğunu; köprü programı da kendisini başlatanın imzalı bir tarayıcı olduğunu
 * (apple/Sources/codeyzer-pass-host, desktop/windows/yardimci.cpp) denetler. Yalnız birinci uç yetmezdi: aynı
 * kullanıcının programı imzalı köprüyü kendisi başlatıp Chrome'muş gibi konuşabilirdi.
 *
 * Paketli uygulama yalnız dağıtım imzasını kabul eder (macOS: Developer ID). Geliştirme çalıştırması (`electron .`,
 * launchGuard.ts › developmentRun) geliştirme imzasını da kabul eder (macOS: takımın Apple Development sertifikası;
 * build.mjs --gelistirme köprüyü onunla imzalar).
 */

/** Apple geliştirici takımımız: imzalı bütün parçalarımız bu takımla imzalı. */
export const APPLE_TEAM = '4JNG5348BY';

/** Developer ID (dağıtım) sertifikası: Apple'ın ara sertifikasındaki ve yaprak sertifikadaki Developer ID işaretleri. */
const DEVELOPER_ID = 'certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';

/** Chrome köprü programının imza kimliği: pakette electron-builder, geliştirmede build.mjs bu kimlikle imzalar. */
export const BRIDGE_IDENTIFIER = 'Codeyzer Pass Bridge';
/** Mac'in otomatik doldurma uzantısı (desktop/mac/doldurma). */
export const AUTOFILL_EXTENSION_IDENTIFIER = 'com.codeyzer.pass.autofill';

/**
 * Kendi programımızın imza gereksinimi (macOS kod imzası gereksinim dili): Apple'ın verdiği sertifika, takımımız ve
 * programın kimliği; geliştirme çalıştırması değilse yalnız Developer ID.
 */
export function ownCodeRequirement(identifier: string, development: boolean): string {
  const parts = ['anchor apple generic', `identifier "${identifier}"`, `certificate leaf[subject.OU] = "${APPLE_TEAM}"`];
  if (!development) parts.push(DEVELOPER_ID);
  return parts.join(' and ');
}
