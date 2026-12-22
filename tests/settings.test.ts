import { describe, expect, it } from 'vitest';
import { DEFAULTS, parseSettings } from '../src/ui/settings';
import { HIGH_CONTRAST, STANDARD, contrastRatio, targetPalette } from '../src/ui/palette';

describe('high-contrast colours option', () => {
  it('is off by default and for saves made before the option existed', () => {
    expect(DEFAULTS.highContrast).toBe(false);
    expect(parseSettings(null).highContrast).toBe(false);
    const old = parseSettings(JSON.stringify({ eventName: 'LAN', dailySeed: true, sound: false, voice: false, topN: 5 }));
    expect(old).toMatchObject({ eventName: 'LAN', topN: 5, highContrast: false });
  });

  it('round-trips when switched on, and junk values fall back safely', () => {
    expect(parseSettings(JSON.stringify({ ...DEFAULTS, highContrast: true })).highContrast).toBe(true);
    expect(parseSettings(JSON.stringify({ highContrast: 'yes' })).highContrast).toBe(false);
    expect(parseSettings('{broken')).toEqual(DEFAULTS);
    expect(parseSettings('[1,2]')).toEqual(DEFAULTS);
  });

  it('switches to yellow enemies and white teammates with black outlines', () => {
    expect(targetPalette(false)).toBe(STANDARD);
    expect(targetPalette(true)).toBe(HIGH_CONTRAST);
    expect(HIGH_CONTRAST).toMatchObject({ enemy: '#ffe600', ally: '#ffffff', outline: '#000000' });
    expect(HIGH_CONTRAST.outlineWidth).toBeGreaterThan(0);
  });

  it('meets WCAG non-text contrast (3:1) against its outline and the dark arena', () => {
    const arena = '#0b1f3a';
    for (const fill of [HIGH_CONTRAST.enemy, HIGH_CONTRAST.ally]) {
      expect(contrastRatio(fill, '#000000')).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(fill, arena)).toBeGreaterThanOrEqual(3);
    }
    // Enemy and teammate must not look alike either.
    expect(contrastRatio(HIGH_CONTRAST.enemy, HIGH_CONTRAST.ally)).toBeGreaterThan(1.1);
  });
});
