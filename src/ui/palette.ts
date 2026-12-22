/** Target colours. High contrast is for bright venues, projectors and colour-vision differences:
 *  enemies become yellow and teammates white, both with a thick black outline. Shapes never change. */
export type TargetPalette = {
  enemy: string;
  enemyGlow: string;
  enemyMark: string;
  ally: string;
  allyMark: string;
  outline: string | null;
  outlineWidth: number;
};

export const STANDARD: TargetPalette = {
  enemy: '#ff4d5e',
  enemyGlow: 'rgba(255, 77, 94, 0.22)',
  enemyMark: '#ffffff',
  ally: '#46a6ff',
  allyMark: '#ffffff',
  outline: null,
  outlineWidth: 0,
};

export const HIGH_CONTRAST: TargetPalette = {
  enemy: '#ffe600',
  enemyGlow: 'rgba(255, 230, 0, 0.28)',
  enemyMark: '#000000',
  ally: '#ffffff',
  allyMark: '#000000',
  outline: '#000000',
  outlineWidth: 5,
};

export function targetPalette(highContrast: boolean): TargetPalette {
  return highContrast ? HIGH_CONTRAST : STANDARD;
}

/** WCAG relative luminance contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
