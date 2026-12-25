import type { UpdateFailure, UpdateStatus } from '../../src/services/update/UpdateService';

/**
 * Güncelleme akışının kararları, saf (MASAUSTU_UYGULAMASI.md 7.11; Codeyzer Screen'in updateFlow'u). updater.ts yalnız
 * kablolar: güncelleyicinin olayları buraya olay olarak gelir, durum arayüze gider. Otomatik indirme yok: yeni sürüm
 * bulununca şerit özet ve "İndir" gösterir, indirme kullanıcı basınca başlar.
 *
 * Burada sabitlenen kararlar (satır içine yazılsa sessizce bozulacak türden):
 * 1. Hata hangi işte doğdu: arka plan denetiminin hatası sessiz kalır, kullanıcının başlattığı indirme "Tekrar dene" ister.
 * 2. İndirilmiş güncelleme beklerken yapılan denetim aynı sürümü yeniden "İndir"e düşürmez; "güncel" cevabı ya da denetim
 *    hatası bekleyen kurulumu silmez.
 * 3. Elle denetimin sonucu manual taşır: kapatılmış şerit geri gelir; arka plan denetimininki taşımaz.
 * 4. Denetim görünen bir sonucu (yeni sürüm, hazır) "denetleniyor"a çevirmez: 6 saatlik denetim şeridi titretmez.
 * 5. Kurulum ayrı bir aşamadır: "Yeniden başlat"tan sonraki hata yutulmaz, şeride "Tekrar dene" olarak düşer.
 */
export interface UpdateFlow {
  status: UpdateStatus | null;
  phase: 'idle' | 'check' | 'download' | 'install';
  /** Süren denetimi kullanıcı mı başlattı (ya da süren arka plan denetimine elle mi basıldı). */
  manual: boolean;
}

export const INITIAL_UPDATE_FLOW: UpdateFlow = { status: null, phase: 'idle', manual: false };

export type UpdateFlowEvent =
  | { type: 'checkStart'; manual: boolean }
  | { type: 'available'; version: string; notes?: string[]; notesUrl?: string }
  | { type: 'notAvailable' }
  | { type: 'downloadStart' }
  | { type: 'progress'; percent: number }
  /** İndirildi ve platformun imza denetiminden geçti (Mac'te Squirrel, Windows'ta IV imzası, Linux'ta kendi imzamız). */
  | { type: 'downloaded'; version: string }
  /** Kullanıcı "Yeniden başlat"a bastı. */
  | { type: 'installStart' }
  | { type: 'error'; failure: UpdateFailure }
  /** Arayüzün dili değişti: aynı sürümün notları o dilde yeniden alındı. */
  | { type: 'notes'; version: string; notes: string[] };

/** Görünür sonucu olan durumlar: denetim bunları "denetleniyor"a çevirmez, denetim hatası silmez. */
function holdsResult(status: UpdateStatus | null): boolean {
  return status?.status === 'available' || status?.status === 'ready' || (status?.status === 'error' && status.during === 'download');
}

const withManual = (status: UpdateStatus, manual: boolean): UpdateStatus => (manual ? { ...status, manual: true } : status);

/** manual bir sonucun niteliğidir, aynı durumun sonraki yayınlarına taşınmaz. */
function stripManual(status: UpdateStatus): UpdateStatus {
  if (!status.manual) return status;
  const { manual: _manual, ...rest } = status;
  return rest;
}

/** Denetim başlatılabilir mi: indirme ya da kurulum sürerken hayır (6 saatlik denetim onları bozmasın). */
export function canCheck(flow: UpdateFlow): boolean {
  return flow.phase !== 'download' && flow.phase !== 'install';
}

/** İndirme başlatılabilir mi: bulunmuş bir sürüm (ya da yarıda kalan indirmesi) varken. */
export function canDownload(flow: UpdateFlow): boolean {
  const status = flow.status;
  if (flow.phase !== 'idle' || !status?.version) return false;
  return status.status === 'available' || (status.status === 'error' && status.during === 'download');
}

/** Kurulum başlatılabilir mi: yalnız indirilmiş ve doğrulanmış bir güncelleme varken. */
export function canInstall(flow: UpdateFlow): boolean {
  return flow.phase === 'idle' && flow.status?.status === 'ready';
}

/**
 * macOS uygulama menüsündeki 'Güncellemeleri Kontrol Et…' bitince: sonuç şeritteyse pencere öne gelir (yeni sürüm, indiriliyor,
 * hazır, indirme ya da kurulum hatası), güncelse "güncel" kutusu, denetlenemediyse hata kutusu.
 */
export function menuCheckOutcome(status: UpdateStatus | null): 'showWindow' | 'upToDate' | 'checkFailed' {
  switch (status?.status) {
    case 'available':
    case 'downloading':
    case 'ready':
      return 'showWindow';
    case 'error':
      return status.during === 'download' ? 'showWindow' : 'checkFailed';
    case 'none':
      return 'upToDate';
    default:
      return 'checkFailed';
  }
}

/**
 * Hatanın kullanıcıya gösterilecek türü. İmza denetimleri: Windows'ta electron-updater'ın IV imzası (`ERR_UPDATER_INVALID_SIGNATURE`),
 * Linux'ta kendi imzamız (updateSignature.ts, `linux-imza`), Mac'te Squirrel'in Developer ID denetimi (iletisi "code
 * signature … did not pass validation").
 */
export function failureOf(error: unknown): UpdateFailure {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ERR_UPDATER_INVALID_SIGNATURE' || code === 'linux-imza') return 'signature';
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  return /code ?signature|did not pass validation|not signed by the application owner/i.test(message) ? 'signature' : 'other';
}

export function reduceUpdate(flow: UpdateFlow, event: UpdateFlowEvent): UpdateFlow {
  const status = flow.status;
  switch (event.type) {
    case 'checkStart': {
      if (!canCheck(flow)) return flow;
      if (flow.phase === 'check') return { ...flow, manual: flow.manual || event.manual };
      const next = status && holdsResult(status) ? stripManual(status) : { status: 'checking' as const };
      return { status: next, phase: 'check', manual: event.manual };
    }
    case 'available': {
      const base: UpdateStatus =
        status?.status === 'ready' && status.version === event.version
          ? { status: 'ready', version: event.version }
          : {
              status: 'available',
              version: event.version,
              ...(event.notes ? { notes: event.notes } : {}),
              ...(event.notesUrl ? { notesUrl: event.notesUrl } : {}),
            };
      return { status: withManual(base, flow.manual), phase: 'idle', manual: false };
    }
    case 'notAvailable': {
      const base: UpdateStatus = status?.status === 'ready' ? stripManual(status) : { status: 'none' };
      return { status: withManual(base, flow.manual), phase: 'idle', manual: false };
    }
    case 'downloadStart': {
      if (!canDownload(flow) || !status?.version) return flow;
      return { status: { status: 'downloading', version: status.version, percent: 0 }, phase: 'download', manual: false };
    }
    case 'progress': {
      if (flow.phase !== 'download' || !status?.version) return flow;
      const percent = Math.min(100, Math.max(0, Math.round(event.percent)));
      return { ...flow, status: { status: 'downloading', version: status.version, percent } };
    }
    case 'downloaded':
      // İndirme sürmüyorsa (kurulum başladı, ya da olay geç geldi) durum değişmez
      if (flow.phase !== 'download') return flow;
      return { status: { status: 'ready', version: event.version }, phase: 'idle', manual: false };
    case 'installStart':
      return canInstall(flow) ? { ...flow, phase: 'install' } : flow;
    case 'error': {
      // Olay ve sözün reddi aynı hatayı iki kez getirir; boştaki hata yok sayılır
      if (flow.phase === 'idle') return flow;
      // Kurulum hatası indirme hatası gibidir: çare aynı (yeniden indir ve kur), şerit "Tekrar dene"
      if (flow.phase === 'download' || flow.phase === 'install') {
        const failure: UpdateFailure = flow.phase === 'install' && event.failure === 'other' ? 'install' : event.failure;
        return {
          status: { status: 'error', during: 'download', ...(status?.version ? { version: status.version } : {}), failure },
          phase: 'idle',
          manual: false,
        };
      }
      if (status && holdsResult(status)) return { status, phase: 'idle', manual: false };
      return { status: withManual({ status: 'error', during: 'check', failure: event.failure }, flow.manual), phase: 'idle', manual: false };
    }
    case 'notes': {
      if (status?.status !== 'available' || status.version !== event.version) return flow;
      return { ...flow, status: { ...stripManual(status), notes: event.notes } };
    }
  }
}
