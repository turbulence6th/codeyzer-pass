// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDeviceFlow, showsInviteQr } from '../../app/addDeviceFlow';

describe('addDeviceFlow', () => {
  it('telefon ya da tablet eklenirken bu cihaz QR gösterir; okuyup okuyamamasından bağımsız', () => {
    expect(addDeviceFlow({ choice: 'mobile', canScan: true, hasMobilePeer: false })).toEqual({ kind: 'showQr' });
    expect(addDeviceFlow({ choice: 'mobile', canScan: false, hasMobilePeer: false })).toEqual({ kind: 'showQr' });
  });

  it('QR okuyabilen cihaz yeni bilgisayarın ekranındaki kodu okur (ters yön)', () => {
    expect(addDeviceFlow({ choice: 'computer', canScan: true, hasMobilePeer: false })).toEqual({ kind: 'scanComputer' });
    expect(addDeviceFlow({ choice: 'computer', canScan: true, hasMobilePeer: true })).toEqual({ kind: 'scanComputer' });
  });

  it('QR okuyamayan cihaz bilgisayar ekleyemez: telefondan eklenir; kasada telefon yoksa önce o eklenir', () => {
    expect(addDeviceFlow({ choice: 'computer', canScan: false, hasMobilePeer: true })).toEqual({ kind: 'phoneNeeded', addPhoneFirst: false });
    expect(addDeviceFlow({ choice: 'computer', canScan: false, hasMobilePeer: false })).toEqual({ kind: 'phoneNeeded', addPhoneFirst: true });
  });
});

describe('showsInviteQr', () => {
  it('davet yalnız QR gösterilirken açılır: seçim yokken ve bilgisayar eklenirken kodun süresi işlemez', () => {
    expect(showsInviteQr(undefined)).toBe(false);
    expect(showsInviteQr({ kind: 'showQr' })).toBe(true);
    expect(showsInviteQr({ kind: 'scanComputer' })).toBe(false);
    expect(showsInviteQr({ kind: 'phoneNeeded', addPhoneFirst: true })).toBe(false);
  });
});
