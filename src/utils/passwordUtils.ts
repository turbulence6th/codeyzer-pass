import type { MsgId } from '../i18n';
import { estimateGuessesLog2 } from './passwordGuesses';

export interface PasswordStrength {
  /** 0-100: tahmini deneme sayısının bit cinsinden değeri × 1.25. */
  score: number;
  level: 'zayif' | 'orta' | 'guclu' | 'cok-guclu';
  color: 'error' | 'warning' | 'info' | 'success';
  requirements: {
    length: boolean;
    lowercase: boolean;
    uppercase: boolean;
    numbers: boolean;
    symbols: boolean;
  };
}

export interface SecurityStatus {
  isWeak: boolean;
  isOld: boolean;
  needsUpdate: boolean;
  lastUpdated?: Date;
  daysSinceUpdate: number;
}

/** Düzeylerin sınırları (log2 deneme sayısı): puan = bit × 1.25, düzey sınırları puanda 40, 60, 80. */
const BITS_TO_SCORE = 1.25;

/**
 * Parolanın gücü: kaç denemede bulunacağının tahmininden (passwordGuesses.ts; uzunluk, rastgelelik, sözlük ve kalıplar).
 * Zayıf: 2^32'den az deneme (çok kullanılan parolalar, sözcük artı rakam, klavye dizileri, tarihler); orta: 2^48'e
 * kadar; güçlü: 2^64'e kadar; çok güçlü: daha fazlası (üreticinin 20 karakterlik parolası ~130 bit). Karakter türleri
 * yalnız öneriler içindir (requirements): puana girmez. Kural değişince özetin sürümü artar (recordSummary.ts ›
 * SUMMARY_VERSION): kayıtların düzeyi yeniden hesaplanır.
 */
export const analyzePasswordStrength = (password: string): PasswordStrength => {
  const requirements = {
    length: password.length >= 12,
    lowercase: /[a-z]/.test(password),
    uppercase: /[A-Z]/.test(password),
    numbers: /\d/.test(password),
    symbols: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password),
  };
  const bits = password ? estimateGuessesLog2(password) : 0;
  const score = Math.max(0, Math.min(100, Math.floor(bits * BITS_TO_SCORE)));
  const [level, color]: [PasswordStrength['level'], PasswordStrength['color']] =
    score >= 80 ? ['cok-guclu', 'success'] : score >= 60 ? ['guclu', 'info'] : score >= 40 ? ['orta', 'warning'] : ['zayif', 'error'];
  return { score, level, color, requirements };
};

/**
 * Parola güvenlik durumunu analiz eder
 */
export const analyzeSecurityStatus = (
  password: string,
  lastUpdated?: string | Date
): SecurityStatus => {
  const strength = analyzePasswordStrength(password);
  const isWeak = strength.score < 60;

  let daysSinceUpdate = 0;
  let lastUpdatedDate: Date | undefined;

  if (lastUpdated) {
    lastUpdatedDate = typeof lastUpdated === 'string' ? new Date(lastUpdated) : lastUpdated;
    daysSinceUpdate = Math.floor(
      (Date.now() - lastUpdatedDate.getTime()) / (1000 * 60 * 60 * 24)
    );
  }

  const isOld = daysSinceUpdate > 90; // 3 aydan eski
  const needsUpdate = isWeak || isOld;

  return {
    isWeak,
    isOld,
    needsUpdate,
    lastUpdated: lastUpdatedDate,
    daysSinceUpdate,
  };
};

/**
 * Parola gücü seviyesi metinleri
 */
export const getStrengthText = (level: PasswordStrength['level']): MsgId => {
  const texts: Record<PasswordStrength['level'], MsgId> = {
    'zayif': 'Zayıf',
    'orta': 'Orta',
    'guclu': 'Güçlü',
    'cok-guclu': 'Çok Güçlü',
  };
  return texts[level];
};

/**
 * Güvenlik önerisi metinleri
 */
export const getSecurityRecommendations = (
  strength: PasswordStrength,
  status: SecurityStatus
): MsgId[] => {
  const recommendations: MsgId[] = [];

  if (!strength.requirements.length) {
    recommendations.push('En az 12 karakter kullanın');
  }
  if (!strength.requirements.uppercase) {
    recommendations.push('Büyük harf ekleyin');
  }
  if (!strength.requirements.lowercase) {
    recommendations.push('Küçük harf ekleyin');
  }
  if (!strength.requirements.numbers) {
    recommendations.push('Rakam ekleyin');
  }
  if (!strength.requirements.symbols) {
    recommendations.push('Özel karakter ekleyin (!@#$%...)');
  }
  if (status.isOld) {
    recommendations.push('Parolayı güncelleyin (90+ gün eski)');
  }

  return recommendations;
}; 