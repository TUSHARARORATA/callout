export type Settings = {
  eventName: string;
  dailySeed: boolean;
  sound: boolean;
  voice: boolean;
  topN: number;
  highContrast: boolean;
};

const KEY = 'callout.v1.settings';
export const DEFAULTS: Settings = { eventName: "Sky's The Limit", dailySeed: false, sound: true, voice: false, topN: 10, highContrast: false };

/** Merge stored JSON over the defaults. Older saves without newer keys keep working; junk falls back to defaults. */
export function parseSettings(raw: string | null): Settings {
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULTS };
    const s = { ...DEFAULTS, ...(parsed as Partial<Settings>) };
    s.highContrast = s.highContrast === true;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function loadSettings(): Settings {
  return parseSettings(localStorage.getItem(KEY));
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
