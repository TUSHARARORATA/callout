export type Settings = {
  eventName: string;
  dailySeed: boolean;
  sound: boolean;
  voice: boolean;
  topN: number;
};

const KEY = 'callout.v1.settings';
export const DEFAULTS: Settings = { eventName: "Sky's The Limit", dailySeed: false, sound: true, voice: false, topN: 10 };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
