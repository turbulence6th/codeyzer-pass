// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PeerTalks } from '../../app/peerTalks';

describe('PeerTalks: konuşma ve "Eşitleniyor…" (POSTA_VE_BULUT.md 3.8 › Kart)', () => {
  it('aynı eşle ikinci konuşma başlamaz, biten konuşmadan sonra başlar', () => {
    const talks = new PeerTalks();
    expect(talks.start('tablet')).toBe(true);
    expect(talks.running('tablet')).toBe(true);
    expect(talks.start('tablet')).toBe(false);
    expect(talks.start('mac')).toBe(true);
    talks.end('tablet');
    expect(talks.running('tablet')).toBe(false);
    expect(talks.start('tablet')).toBe(true);
  });

  it('cevap gelmeyen deneme eşitleniyor göstermez ve arayüzü yenilettirmez', () => {
    // Uyuyan tablet: adresi çözülmüyor ya da bağlantı zaman aşımına uğruyor, kart "Değişiklikler yolda"da kalmalı
    const talks = new PeerTalks();
    talks.start('tablet');
    expect(talks.talking('tablet')).toBe(false);
    expect(talks.end('tablet')).toBe(false);
    expect(talks.talking('tablet')).toBe(false);
  });

  it('eş cevap verince eşitleniyor, konuşma bitene kadar; yalnız ilk cevap arayüzü yenilettirir', () => {
    const talks = new PeerTalks();
    talks.start('tablet');
    expect(talks.heard('tablet')).toBe(true);
    expect(talks.talking('tablet')).toBe(true);
    expect(talks.heard('tablet')).toBe(false);
    expect(talks.talking('tablet')).toBe(true);
    expect(talks.end('tablet')).toBe(true);
    expect(talks.talking('tablet')).toBe(false);
  });

  it('konuşma dışındaki cevap (yoklama) eşitleniyor göstermez', () => {
    const talks = new PeerTalks();
    expect(talks.heard('tablet')).toBe(false);
    expect(talks.talking('tablet')).toBe(false);
  });

  it('yeni konuşma yine cevap bekler', () => {
    const talks = new PeerTalks();
    talks.start('tablet');
    talks.heard('tablet');
    talks.end('tablet');
    talks.start('tablet');
    expect(talks.talking('tablet')).toBe(false);
  });
});
