// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DialogSession } from '../../ui/dialogSession';

describe('pencerenin oturumu (bekleyen işin sonucu kapanan pencereye düşmez)', () => {
  it('pencere kapanınca, açıkken başlayan işin sonucu bırakılır', () => {
    // Tarayıcıdan aktarmada plan hesaplanırken pencere kapanırsa dosyanın metni (bütün parolalar) bellekte kalmamalı
    const session = new DialogSession();
    const token = session.token();
    expect(session.current(token)).toBe(true);
    session.restart();
    expect(session.current(token)).toBe(false);
  });

  it('kapanıp yeniden açılan pencere de önceki oturumun sonucunu almaz', () => {
    const session = new DialogSession();
    const token = session.token();
    session.restart();
    session.restart();
    expect(session.current(token)).toBe(false);
    expect(session.current(session.token())).toBe(true);
  });
});
