// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { closeAction, formChanged } from '../../ui/formGuard';

describe('kaydedilmemiş form', () => {
  it('pencerenin dışına tıklamak formu hiç kapatmamalı; Escape ve kapat düğmesi değişiklik varsa sormalı', () => {
    // Üretilen parola sitede kullanılmış olabilir: sorusuz kapanırsa hiçbir yerde kalmaz
    expect(closeAction('backdropClick', false)).toBe('ignore');
    expect(closeAction('backdropClick', true)).toBe('ignore');
    expect(closeAction('escapeKeyDown', false)).toBe('close');
    expect(closeAction('escapeKeyDown', true)).toBe('confirm');
    expect(closeAction('button', false)).toBe('close');
    expect(closeAction('button', true)).toBe('confirm');
  });

  it('herhangi bir alan ilk halinden farklıysa form değişmiştir', () => {
    const ilk = { site: 'GitHub', parola: '' };
    expect(formChanged(ilk, { site: 'GitHub', parola: '' })).toBe(false);
    expect(formChanged(ilk, { site: 'GitHub', parola: 'üretilen-parola' })).toBe(true);
    expect(formChanged(ilk, { site: 'GitLab', parola: '' })).toBe(true);
  });
});
