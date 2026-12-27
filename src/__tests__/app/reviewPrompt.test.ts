// @vitest-environment node
/**
 * Mağaza değerlendirmesi (IOS_UYGULAMASI.md 8.6, ANDROID_UYGULAMASI.md 14.6, ARAYUZ_KURALLARI.md 5.19): telefon mağazanın
 * kendi değerlendirme penceresini yalnız kullanıcının işi iyi bittiği anda ve seyrek ister. Karar saf: kurulumdan 7 gün,
 * 5 kullanım günü, sürüm başına bir kez, iki istek arası 120 gün; eşleştirme, onay, kilit, meşguliyet ve hatanın
 * hemen ardında hiç. Pencerenin gösterilip gösterilmediği bilinmez; hata hiçbir zaman kullanıcıya gösterilmez.
 */
import { describe, expect, it } from 'vitest';
import {
  calmOf,
  countActiveDay,
  dayNumber,
  normalizeReviewHistory,
  REVIEW_RULES,
  ReviewCalm,
  ReviewHistory,
  ReviewPrompter,
  reviewVerdict,
} from '../../app/reviewPrompt';
import { normalizeSettings } from '../../app/settings';

const DAY = 24 * 60 * 60 * 1000;
/** Yerel saatle öğlen: gün sınırına denk gelmesin. */
const start = new Date(2026, 11, 1, 12).getTime();
const calm: ReviewCalm = { unlocked: true, busy: false, interrupted: false };

/** Kurulumdan `age` gün sonra, `days` kullanım günüyle, hiç sorulmamış geçmiş. */
const history = (days = 5, extra: Partial<ReviewHistory> = {}): ReviewHistory => ({ since: start, days, lastDay: dayNumber(start), ...extra });

describe('kullanım günleri (countActiveDay)', () => {
  it('ilk açılış sayacı başlatır: kurulum zamanı o an, bir gün', () => {
    expect(countActiveDay(undefined, start)).toEqual({ since: start, days: 1, lastDay: dayNumber(start) });
  });

  it('aynı gün ikinci açılış bir şey değiştirmez (diske yazılmaz)', () => {
    const first = countActiveDay(undefined, start)!;
    expect(countActiveDay(first, start + 3 * 60 * 60 * 1000)).toBeUndefined();
  });

  it('ertesi gün bir gün eklenir; saat geri gidince sayılmaz', () => {
    const first = countActiveDay(undefined, start)!;
    const next = countActiveDay(first, start + DAY)!;
    expect(next).toEqual({ ...first, days: 2, lastDay: dayNumber(start + DAY) });
    expect(countActiveDay(next, start - DAY)).toBeUndefined();
  });

  it('sorulma bilgisi korunur', () => {
    const asked = history(3, { askedAt: start, askedVersion: '4.1.0' });
    expect(countActiveDay(asked, start + DAY)).toMatchObject({ askedAt: start, askedVersion: '4.1.0', days: 4 });
  });
});

describe('karar (reviewVerdict)', () => {
  const at = (days: number) => start + days * DAY;

  it('7 gün ve 5 kullanım gününden sonra, sakin anda: sor', () => {
    expect(REVIEW_RULES).toMatchObject({ minAgeDays: 7, minActiveDays: 5, minGapDays: 120 });
    expect(reviewVerdict(history(5), calm, '4.1.0', at(7))).toBe('ask');
  });

  it('geçmiş yoksa ya da yeni kurulumsa sorma', () => {
    expect(reviewVerdict(undefined, calm, '4.1.0', at(30))).toBe('no-history');
    expect(reviewVerdict(history(10), calm, '4.1.0', at(6.9))).toBe('too-new');
  });

  it('az kullanıldıysa sorma', () => {
    expect(reviewVerdict(history(4), calm, '4.1.0', at(30))).toBe('too-little-use');
  });

  it('aynı sürümde ikinci kez sorma; yeni sürümde de 120 gün dolmadan sorma', () => {
    const asked = history(40, { askedAt: at(10), askedVersion: '4.1.0' });
    expect(reviewVerdict(asked, calm, '4.1.0', at(400))).toBe('asked-this-version');
    expect(reviewVerdict(asked, calm, '4.2.0', at(10 + 119))).toBe('asked-recently');
    expect(reviewVerdict(asked, calm, '4.2.0', at(10 + 120))).toBe('ask');
  });

  it('saat geri gittiyse (kurulum ya da son istek gelecekte) sorma', () => {
    expect(reviewVerdict(history(10, { since: at(50) }), calm, '4.1.0', at(20))).toBe('too-new');
    expect(reviewVerdict(history(10, { askedAt: at(50), askedVersion: '4.0.6' }), calm, '4.1.0', at(20))).toBe('asked-recently');
  });

  it('sürüm okunamadıysa sorma', () => {
    expect(reviewVerdict(history(10), calm, '', at(30))).toBe('no-version');
  });

  it('kilitliyken, meşgulken ya da ekranda başka bir iş (eşleştirme, onay, uyarı) varken sorma', () => {
    expect(reviewVerdict(history(10), { ...calm, unlocked: false }, '4.1.0', at(30))).toBe('not-calm');
    expect(reviewVerdict(history(10), { ...calm, busy: true }, '4.1.0', at(30))).toBe('not-calm');
    expect(reviewVerdict(history(10), { ...calm, interrupted: true }, '4.1.0', at(30))).toBe('not-calm');
  });

  it('bir hatanın hemen ardından sorma: 10 dakika beklenir', () => {
    const now = at(30);
    expect(reviewVerdict(history(10), { ...calm, lastFailureAt: now - 60_000 }, '4.1.0', now)).toBe('after-failure');
    expect(reviewVerdict(history(10), { ...calm, lastFailureAt: now - REVIEW_RULES.quietAfterFailureMs }, '4.1.0', now)).toBe('ask');
  });
});

describe('sakin an (calmOf)', () => {
  const quiet = {
    phase: 'unlocked' as const,
    busy: 0,
    pairing: undefined,
    newDevices: [],
    savedLoginQuestions: [],
    extensionApproval: undefined,
    keysLost: undefined,
    selfRemoved: false,
    leaving: false,
    conflicts: [],
    unreadable: [],
  };

  it('açık, boşta ve ekranda başka iş yokken sakin', () => {
    expect(calmOf(quiet)).toEqual({ unlocked: true, busy: false, interrupted: false });
  });

  it('kurulum, kilit ve meşguliyet sakin değil', () => {
    expect(calmOf({ ...quiet, phase: 'setup' }).unlocked).toBe(false);
    expect(calmOf({ ...quiet, phase: 'locked' }).unlocked).toBe(false);
    expect(calmOf({ ...quiet, busy: 1 }).busy).toBe(true);
  });

  it('eşleştirme (bitmiş olsa da ekrandayken), yeni cihaz bildirimi, kaydetme sorusu, tarayıcı onayı, ayrılış ve uyarılar araya girer', () => {
    const cases = [
      { pairing: { role: 'inviter', stage: 'done', joiner: {} } },
      { newDevices: ['b'] },
      { savedLoginQuestions: [{}] },
      { extensionApproval: {} },
      { keysLost: 'Anahtarlar silindi.' },
      { selfRemoved: true },
      { leaving: true },
      { conflicts: [{}] },
      { unreadable: ['x'] },
    ];
    for (const extra of cases) expect(calmOf({ ...quiet, ...extra } as never).interrupted, JSON.stringify(extra)).toBe(true);
  });

  it('arayüz sakin değil derse (açık bir pencere, görünmeyen sayfa) araya girer: VaultApp yalnız kendi durumunu bilir', () => {
    expect(calmOf(quiet, false).interrupted).toBe(true);
    expect(calmOf(quiet, true)).toEqual({ unlocked: true, busy: false, interrupted: false });
  });
});

describe('ayarda saklanması (cihaza özel, eşitlenmez)', () => {
  it('geçerli geçmiş ayarda kalır; önceki sürümün ayarında yok, bozuk değer yok sayılır', () => {
    const saved = history(6, { askedAt: start + DAY, askedVersion: '4.1.0' });
    expect(normalizeSettings({ review: saved }).review).toEqual(saved);
    expect(normalizeSettings({}).review).toBeUndefined();
    expect(normalizeSettings({ review: 'evet' }).review).toBeUndefined();
    expect(normalizeReviewHistory({ since: start, days: -1, lastDay: 1 })).toBeUndefined();
    expect(normalizeReviewHistory({ since: start, days: 2, lastDay: 20261201, askedAt: 'dün' })).toEqual({ since: start, days: 2, lastDay: 20261201 });
  });
});

describe('ReviewPrompter', () => {
  function prompter(options: { history?: ReviewHistory; requested?: boolean; version?: string; calm?: ReviewCalm; now?: number } = {}) {
    let stored = options.history;
    let now = options.now ?? start + 30 * DAY;
    let currentCalm = options.calm ?? calm;
    const scheduled: Array<{ run: () => void; ms: number }> = [];
    const requests: number[] = [];
    const prompter = new ReviewPrompter({
      service: {
        request: async () => {
          requests.push(now);
          if (options.requested === undefined) return true;
          return options.requested;
        },
        version: async () => options.version ?? '4.1.0',
      },
      now: () => now,
      history: () => stored,
      save: async (next) => {
        stored = next;
      },
      calm: () => currentCalm,
      later: (run, ms) => scheduled.push({ run, ms }),
    });
    const runScheduled = async () => {
      const due = scheduled.splice(0);
      due.forEach(({ run }) => run());
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    return {
      prompter,
      scheduled,
      requests,
      runScheduled,
      stored: () => stored,
      setNow: (value: number) => (now = value),
      setCalm: (value: ReviewCalm) => (currentCalm = value),
    };
  }

  it('kilit açılışı kullanım gününü sayar', async () => {
    const test = prompter();
    await test.prompter.active();
    expect(test.stored()).toMatchObject({ days: 1 });
  });

  it('mutlu an: kısa bir beklemeden sonra mağazanın penceresini ister, isteği sürümle kaydeder', async () => {
    const test = prompter({ history: history(6) });
    test.prompter.happy('recordSaved');
    expect(test.requests).toEqual([]);
    expect(test.scheduled[0].ms).toBe(REVIEW_RULES.delayMs);
    await test.runScheduled();
    expect(test.requests).toHaveLength(1);
    expect(test.stored()).toMatchObject({ askedVersion: '4.1.0', askedAt: start + 30 * DAY });
  });

  it('uygun değilse hiç istemez ve bir şey yazmaz', async () => {
    const test = prompter({ history: history(2) });
    test.prompter.happy('importDone');
    await test.runScheduled();
    expect(test.requests).toEqual([]);
    expect(test.stored()).toEqual(history(2));
  });

  it('beklerken ekran değişirse (kilit, eşleştirme) istemez', async () => {
    const test = prompter({ history: history(6) });
    test.prompter.happy('deviceAdded');
    test.setCalm({ ...calm, unlocked: false });
    await test.runScheduled();
    expect(test.requests).toEqual([]);
  });

  it('beklerken bir iş düşerse istemez', async () => {
    const test = prompter({ history: history(6) });
    test.prompter.happy('recordSaved');
    test.prompter.failed();
    await test.runScheduled();
    expect(test.requests).toEqual([]);
  });

  it('art arda mutlu anlar tek istek olur; sonraki an bu sürümde istemez', async () => {
    const test = prompter({ history: history(6) });
    test.prompter.happy('recordSaved');
    test.prompter.happy('recordSaved');
    expect(test.scheduled).toHaveLength(1);
    await test.runScheduled();
    test.prompter.happy('importDone');
    await test.runScheduled();
    expect(test.requests).toHaveLength(1);
  });

  it('beklerken kullanıcı bir şey kopyalarsa (cancel) istemez; sonraki mutlu an yeniden bekler', async () => {
    const test = prompter({ history: history(6) });
    test.prompter.happy('recordSaved');
    test.prompter.cancel();
    await test.runScheduled();
    expect(test.requests).toEqual([]);

    test.prompter.happy('recordSaved');
    expect(test.scheduled).toHaveLength(1);
    await test.runScheduled();
    expect(test.requests).toHaveLength(1);
  });

  it('istek sürerken cancel yalnız bekleyeni bırakır: sürmekte olan istek varken ikinci istek başlamaz', async () => {
    let stored: ReviewHistory | undefined = history(6);
    let release: (shown: boolean) => void = () => undefined;
    const scheduled: Array<() => void> = [];
    let requests = 0;
    const prompter = new ReviewPrompter({
      service: {
        request: () => {
          requests++;
          return new Promise<boolean>((resolve) => (release = resolve));
        },
        version: async () => '4.1.0',
      },
      now: () => start + 30 * DAY,
      history: () => stored,
      save: async (next) => {
        stored = next;
      },
      calm: () => calm,
      later: (run) => scheduled.push(run),
    });
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
    prompter.happy('recordSaved');
    scheduled.splice(0).forEach((run) => run());
    await tick();
    expect(requests).toBe(1);

    // Mağazanın penceresi açılırken kullanıcı kopyaladı, sonra yine mutlu an
    prompter.cancel();
    prompter.happy('recordSaved');
    expect(scheduled).toHaveLength(0);

    release(true);
    await tick();
    await tick();
    expect(requests).toBe(1);
    expect(stored).toMatchObject({ askedVersion: '4.1.0' });
  });

  it('pencereyi açamayan kurulum (elle kurulan Android, mağazasız cihaz) sorulmuş sayılmaz', async () => {
    const test = prompter({ history: history(6), requested: false });
    test.prompter.happy('recordSaved');
    await test.runScheduled();
    expect(test.requests).toHaveLength(1);
    expect(test.stored()?.askedAt).toBeUndefined();
  });

  it('yerel katmanın hatası yutulur, kullanıcıya hiçbir şey gösterilmez', async () => {
    let stored: ReviewHistory | undefined = history(6);
    const scheduled: Array<() => void> = [];
    const prompter = new ReviewPrompter({
      service: { request: async () => Promise.reject(new Error('Play yok')), version: async () => '4.1.0' },
      now: () => start + 30 * DAY,
      history: () => stored,
      save: async (next) => {
        stored = next;
      },
      calm: () => calm,
      later: (run) => scheduled.push(run),
    });
    prompter.happy('recordSaved');
    scheduled.splice(0).forEach((run) => run());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stored.askedAt).toBeUndefined();
  });
});
