// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  canCheck,
  canDownload,
  canInstall,
  failureOf,
  INITIAL_UPDATE_FLOW,
  menuCheckOutcome,
  reduceUpdate,
  type UpdateFlow,
  type UpdateFlowEvent,
} from '../../../desktop/src/updateFlow';

/**
 * Güncelleme akışının kararları (MASAUSTU_UYGULAMASI.md 7.11; Codeyzer Screen'in updateFlow'u): otomatik indirme yok, yeni
 * sürüm görülünce şerit özet ve "İndir" gösterir. Hata hangi işte doğdu (arka plan denetimi sessiz, kullanıcının indirmesi
 * "Tekrar dene"), indirilmiş güncelleme yeniden denetimde "İndir"e geri düşmesin, elle denetimin sonucu kapatılmış şeridi
 * geri getirsin, kurulum ayrı aşama.
 */
const run = (events: UpdateFlowEvent[], from: UpdateFlow = INITIAL_UPDATE_FLOW): UpdateFlow => events.reduce(reduceUpdate, from);

const available = (version = '4.0.1'): UpdateFlowEvent => ({ type: 'available', version, notes: ['özet'], notesUrl: 'https://x' });

describe('denetim', () => {
  it('yeni sürüm: available (indirmeden), notlarla', () => {
    const flow = run([{ type: 'checkStart', manual: false }, available()]);
    expect(flow.status).toEqual({ status: 'available', version: '4.0.1', notes: ['özet'], notesUrl: 'https://x' });
    expect(flow.phase).toBe('idle');
  });

  it('güncel: none', () => {
    expect(run([{ type: 'checkStart', manual: false }, { type: 'notAvailable' }]).status).toEqual({ status: 'none' });
  });

  it('elle denetimin sonucu manual taşır, arka planınki taşımaz', () => {
    expect(run([{ type: 'checkStart', manual: true }, available()]).status?.manual).toBe(true);
    expect(run([{ type: 'checkStart', manual: true }, { type: 'notAvailable' }]).status?.manual).toBe(true);
    expect(run([{ type: 'checkStart', manual: false }, available()]).status?.manual).toBeUndefined();
  });

  it('süren arka plan denetimine elle basılırsa sonuç yine manual', () => {
    expect(run([{ type: 'checkStart', manual: false }, { type: 'checkStart', manual: true }, available()]).status?.manual).toBe(true);
  });

  it('denetim hatası during=check (şerit sessiz kalır), türüyle', () => {
    expect(run([{ type: 'checkStart', manual: false }, { type: 'error', failure: 'other' }]).status).toEqual({ status: 'error', during: 'check', failure: 'other' });
  });

  it('görünen sonuç denetim sürerken "denetleniyor"a dönmez (şerit titremez)', () => {
    const shown = run([{ type: 'checkStart', manual: false }, available()]);
    expect(run([{ type: 'checkStart', manual: false }], shown).status?.status).toBe('available');
  });
});

describe('indirme yalnız kullanıcı basınca', () => {
  const started = run([{ type: 'checkStart', manual: false }, available(), { type: 'downloadStart' }]);

  it('available → downloading (sürüm taşınır)', () => {
    expect(started.status).toEqual({ status: 'downloading', version: '4.0.1', percent: 0 });
    expect(started.phase).toBe('download');
  });

  it('ilerleme yuvarlanır ve 0–100 arasında kalır; bitti → ready', () => {
    expect(run([{ type: 'progress', percent: 42.6 }], started).status).toEqual({ status: 'downloading', version: '4.0.1', percent: 43 });
    expect(run([{ type: 'progress', percent: 140 }], started).status?.percent).toBe(100);
    const done = run([{ type: 'downloaded', version: '4.0.1' }], started);
    expect(done.status).toEqual({ status: 'ready', version: '4.0.1' });
    expect(done.phase).toBe('idle');
  });

  it('indirme hatası during=download, sürüm ve türüyle ("Tekrar dene"); yeniden indirilebilir', () => {
    const failed = run([{ type: 'error', failure: 'signature' }], started);
    expect(failed.status).toEqual({ status: 'error', during: 'download', version: '4.0.1', failure: 'signature' });
    expect(canDownload(failed)).toBe(true);
  });

  it('aynı hata iki kez gelir (olay ve sözün reddi): ikincisi durumu bozmaz', () => {
    const once = run([{ type: 'error', failure: 'other' }], started);
    expect(run([{ type: 'error', failure: 'signature' }], once)).toEqual(once);
  });

  it('bulunmuş sürüm yokken indirme başlamaz; indirme sürerken denetim başlamaz', () => {
    expect(canDownload(INITIAL_UPDATE_FLOW)).toBe(false);
    expect(run([{ type: 'downloadStart' }])).toEqual(INITIAL_UPDATE_FLOW);
    expect(canDownload(run([{ type: 'checkStart', manual: false }, { type: 'notAvailable' }]))).toBe(false);
    expect(canCheck(started)).toBe(false);
    expect(canCheck(INITIAL_UPDATE_FLOW)).toBe(true);
  });

  it('indirme sürmüyorken gelen "indirildi" durumu değiştirmez', () => {
    const shown = run([{ type: 'checkStart', manual: false }, available()]);
    expect(run([{ type: 'downloaded', version: '4.0.1' }], shown)).toEqual(shown);
  });
});

describe('indirilmiş güncelleme bekliyorken yeniden denetim', () => {
  const downloaded = run([{ type: 'checkStart', manual: false }, available(), { type: 'downloadStart' }, { type: 'downloaded', version: '4.0.1' }]);

  it('aynı sürüm ready kalır ("İndir"e düşmez); elle denetimse manual', () => {
    expect(run([{ type: 'checkStart', manual: true }, available('4.0.1')], downloaded).status).toEqual({ status: 'ready', version: '4.0.1', manual: true });
  });

  it('denetim sürerken ready görünür', () => {
    expect(run([{ type: 'checkStart', manual: false }], downloaded).status?.status).toBe('ready');
  });

  it('daha yeni sürüm available olur', () => {
    const newer = run([{ type: 'checkStart', manual: false }, available('4.0.2')], downloaded);
    expect(newer.status).toMatchObject({ status: 'available', version: '4.0.2' });
  });

  it('denetim hatası ya da "güncel" cevabı bekleyen kurulumu silmez', () => {
    for (const event of [{ type: 'error', failure: 'other' }, { type: 'notAvailable' }] as UpdateFlowEvent[]) {
      expect(run([{ type: 'checkStart', manual: false }, event], downloaded).status).toEqual({ status: 'ready', version: '4.0.1' });
    }
  });
});

describe('kurulum ayrı aşama', () => {
  const ready = run([{ type: 'checkStart', manual: false }, available(), { type: 'downloadStart' }, { type: 'downloaded', version: '4.0.1' }]);

  it('yalnız indirilmiş güncelleme kurulur; kurulum sürerken denetim ve indirme yok', () => {
    expect(canInstall(ready)).toBe(true);
    expect(canInstall(INITIAL_UPDATE_FLOW)).toBe(false);
    expect(canInstall(run([{ type: 'checkStart', manual: false }, available()]))).toBe(false);
    const installing = run([{ type: 'installStart' }], ready);
    expect(installing.phase).toBe('install');
    expect(canCheck(installing)).toBe(false);
    expect(canDownload(installing)).toBe(false);
  });

  it('kurulum hatası "Tekrar dene"ye düşer: genel hata kurulamadı, imza reddi imza olarak', () => {
    expect(run([{ type: 'installStart' }, { type: 'error', failure: 'other' }], ready).status).toEqual({ status: 'error', during: 'download', version: '4.0.1', failure: 'install' });
    // Linux: kurulumdan önce kapı dosyayı reddetti (değişmiş ya da onaysız)
    expect(run([{ type: 'installStart' }, { type: 'error', failure: 'signature' }], ready).status?.failure).toBe('signature');
  });
});

describe('dil değişince notlar', () => {
  it('aynı sürümün notları güncellenir, manual taşınmaz; başka sürümünkiler yok sayılır', () => {
    const flow = run([{ type: 'checkStart', manual: true }, available(), { type: 'notes', version: '4.0.1', notes: ['English'] }]);
    expect(flow.status).toEqual({ status: 'available', version: '4.0.1', notes: ['English'], notesUrl: 'https://x' });
    expect(run([{ type: 'notes', version: '9.9.9', notes: ['x'] }], flow)).toEqual(flow);
  });
});

describe('uygulama menüsünden denetimin sonucu', () => {
  it('şeritte gösterilecek sonuç pencereyi öne getirir; güncel ve denetlenemedi kutuyla', () => {
    for (const status of [
      { status: 'available', version: '2' },
      { status: 'ready', version: '2' },
      { status: 'downloading', version: '2', percent: 10 },
      { status: 'error', during: 'download', version: '2', failure: 'other' },
    ] as const) {
      expect(menuCheckOutcome(status), status.status).toBe('showWindow');
    }
    expect(menuCheckOutcome({ status: 'none' })).toBe('upToDate');
    expect(menuCheckOutcome({ status: 'error', during: 'check', failure: 'other' })).toBe('checkFailed');
    expect(menuCheckOutcome(null)).toBe('checkFailed');
  });
});

describe('hatanın kullanıcıya gösterilen türü', () => {
  it('imza denetimleri: Windows (IV), Linux (kendi imzamız) ve Mac (Squirrel); gerisi genel', () => {
    expect(failureOf(Object.assign(new Error('New version 4.0.1 is not signed by the application owner: x'), { code: 'ERR_UPDATER_INVALID_SIGNATURE' }))).toBe('signature');
    expect(failureOf(Object.assign(new Error('x'), { code: 'linux-imza' }))).toBe('signature');
    expect(failureOf(new Error('Code signature at URL file:///tmp/x.app did not pass validation: code failed to satisfy specified code requirement(s)'))).toBe('signature');
    expect(failureOf(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe('other');
    expect(failureOf(undefined)).toBe('other');
  });
});
