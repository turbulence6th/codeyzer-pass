import { useEffect, useMemo, useState } from 'react';
import { useMediaQuery } from '@mui/material';
import { parseOtpAuth, totp } from '../core';
import type { TotpCode } from '../core';
import { hasApps, isReused, isWeak, matchesQuery } from '../app/recordView';
import type { RecordSummary } from '../app/recordSummary';
import type { CurrentCode } from '../app/VaultApp';
import { useVault } from './AppContext';
import { visibleFilters, type VaultFilter } from './vaultFilters';

/** Masaüstü yerleşimi (kenar çubuğu + liste + detay) için en az genişlik. */
export const DESKTOP_MIN_WIDTH = 960;

export function useIsDesktop(): boolean {
  return useMediaQuery(`(min-width: ${DESKTOP_MIN_WIDTH}px)`);
}

/** Geri sayımlar için her aralıkta yenilenen saat. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export interface LiveOtp {
  code: string;
  /** Kodun geçerli kalacağı saniye. */
  remaining: number;
  period: number;
}

/**
 * Formdaki (henüz kaydedilmemiş) doğrulama kodu: her saniye kalan süre, dönem dolunca yeni kod. Anahtar okunamıyorsa
 * undefined. Kasadaki kaydın kodu için useRecordCode (anahtar arayüze gelmez).
 */
export function useTotp(otp: string | undefined): LiveOtp | undefined {
  const params = useMemo(() => {
    if (!otp) return undefined;
    try {
      return parseOtpAuth(otp);
    } catch {
      return undefined;
    }
  }, [otp]);
  const now = useNow(1000);
  const counter = params ? Math.floor(now / 1000 / params.period) : undefined;
  const [current, setCurrent] = useState<TotpCode>();
  useEffect(() => {
    if (!params) {
      setCurrent(undefined);
      return;
    }
    let cancelled = false;
    void totp(params, Date.now()).then((result) => {
      if (!cancelled) setCurrent(result);
    });
    return () => {
      cancelled = true;
    };
  }, [params, counter]);
  if (!params || !current) return undefined;
  return { code: current.code, remaining: Math.max(0, Math.ceil((current.expiresAt - now) / 1000)), period: params.period };
}

/**
 * Kasadaki kaydın doğrulama kodu (VaultApp.currentCode): anahtar arayüze gelmez, yalnız kod ve süresi. Kod dönem dolunca
 * ya da kayıt değişince (hlc) yeniden istenir, kalan süre her saniye. Okunamazsa undefined.
 */
export function useRecordCode(id: string | undefined, hlc?: string): LiveOtp | undefined {
  const app = useVault();
  const now = useNow(1000);
  const [current, setCurrent] = useState<CurrentCode & { key: string }>();
  const key = `${id ?? ''}\n${hlc ?? ''}`;
  const stale = !current || current.key !== key || now >= current.expiresAt;
  useEffect(() => {
    if (!id || !stale) return;
    let cancelled = false;
    app.currentCode(id).then(
      (code) => {
        if (!cancelled) setCurrent({ ...code, key });
      },
      () => {
        if (!cancelled) setCurrent(undefined);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [app, id, key, stale]);
  if (!id || !current || current.key !== key) return undefined;
  return { code: current.code, remaining: Math.max(0, Math.ceil((current.expiresAt - now) / 1000)), period: current.period };
}

export type { VaultFilter } from './vaultFilters';

const FILTERS: Record<Exclude<VaultFilter, 'all'>, (record: RecordSummary) => boolean> = { weak: isWeak, reused: isReused, apps: hasApps };

/** Kasa listesinin arama ve filtre durumu. */
export function useVaultList(records: RecordSummary[], initial?: { query: string; filter: VaultFilter }) {
  const [query, setQuery] = useState(initial?.query ?? '');
  const [filter, setFilter] = useState<VaultFilter>(initial?.filter ?? 'all');
  // Çip sayıları aramanın sonuçlarından: "Sonuç yok." yanında "Tümü · 144" yazmasın
  const matching = useMemo(() => records.filter((record) => matchesQuery(record, query)), [records, query]);
  const counts = useMemo(
    () => ({
      all: matching.length,
      weak: matching.filter(isWeak).length,
      reused: matching.filter(isReused).length,
      apps: matching.filter(hasApps).length,
    }),
    [matching]
  );
  // Hangi çiplerin görüneceği bütün kasadan (aramadan değil): yazdıkça çipler gelip gitmez
  const totals = useMemo(
    () => ({ all: records.length, weak: records.filter(isWeak).length, reused: records.filter(isReused).length, apps: records.filter(hasApps).length }),
    [records]
  );
  const visible = useMemo(() => visibleFilters(totals, filter), [totals, filter]);
  const items = useMemo(
    () => (filter === 'all' ? matching : matching.filter(FILTERS[filter])),
    [matching, filter]
  );
  return { query, setQuery, filter, setFilter, counts, visible, items };
}
