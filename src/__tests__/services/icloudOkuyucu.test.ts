// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { IosCloudPostService } from '../../services/cloudPost/cloudPostServiceFactory';
import { DriveCloudPostService } from '../../services/cloudPost/DriveCloudPostService';
import { NoDriveTransport } from '../../services/cloudPost/driveTransportFactory';
import type { CloudPostService } from '../../services/cloudPost/CloudPostService';

/**
 * Okur işareti olmayan bulutta kimin okuduğu varsayılır (AGENTS.md: ortak kod platformun adını bilmez; karar bulutun servisinde):
 * iCloud'u Apple cihazları okur, Drive'da okuyucu işaretle bilinir (varsayım yok).
 */
describe('okur işareti olmayan bulutun varsayılan okuyucusu (presumedReader)', () => {
  it('iCloud: iPhone, iPad ve Mac okur; Android, Windows ve Linux okumaz', () => {
    const icloud = new IosCloudPostService({} as ConstructorParameters<typeof IosCloudPostService>[0]);
    expect(icloud.presumedReader?.('ios')).toBe(true);
    expect(icloud.presumedReader?.('macos')).toBe(true);
    for (const platform of ['android', 'windows', 'linux'] as const) expect(icloud.presumedReader?.(platform)).toBe(false);
  });

  it('Drive varsaymaz: okuyucu işaretle bilinir', () => {
    const drive: CloudPostService = new DriveCloudPostService(new NoDriveTransport());
    expect(drive.presumedReader).toBeUndefined();
  });
});
