// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { AppPhase } from '../../app/VaultApp';
import { connectStepDialog } from '../../app/stepDialog';

function fakeApp(phase: AppPhase = 'unlocked') {
  let state = { phase, records: 0 };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: Partial<typeof state>) {
      state = { ...state, ...next };
      listeners.forEach((listener) => listener());
    },
  };
}

describe('ilk adımların aktarma penceresi', () => {
  it('kasa dolunca (ilk adımlar gider) pencere açık kalır', () => {
    const app = fakeApp();
    const store = connectStepDialog(app);
    store.open('chrome');
    app.set({ records: 12 });
    expect(store.get()).toBe('chrome');
  });

  it('kasa kilitlenince kapanır: kilit açılınca boş pencere yeniden çıkmaz', () => {
    const app = fakeApp();
    const store = connectStepDialog(app);
    let changes = 0;
    store.subscribe(() => changes++);
    store.open('codes');
    app.set({ phase: 'locked' });
    expect(store.get()).toBeUndefined();
    app.set({ phase: 'unlocked' });
    expect(store.get()).toBeUndefined();
    expect(changes).toBe(2);
  });

  it('kasa açık değilken açılmaz', () => {
    const store = connectStepDialog(fakeApp('locked'));
    store.open('chrome');
    expect(store.get()).toBeUndefined();
  });

  it('ipucu şeridinin açtığı yedek penceresi şerit giderken kalır (güncelleme şeridi gelir, ipucu değişir)', () => {
    // Pencere şeridin içindeyken şerit kalkınca yazılan yedek parolası kayboluyor, süren yedek penceresiz kaydetme açıyordu
    const app = fakeApp();
    const store = connectStepDialog(app);
    store.open('backup');
    app.set({ records: 3 });
    expect(store.get()).toBe('backup');
    app.set({ phase: 'locked' });
    expect(store.get()).toBeUndefined();
  });
});
