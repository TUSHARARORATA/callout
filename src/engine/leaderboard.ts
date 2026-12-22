/**
 * Local, offline leaderboard. Storage is injected (localStorage in the browser, a Map in tests),
 * so the booth needs no Wi-Fi and no server.
 */
export type ScoreEntry = {
  initials: string;
  score: number;
  medianReactionMs: number | null;
  accuracy: number;
  title: string;
  at: number;
  /** Local calendar day, YYYY-MM-DD. "Today's top 10" resets itself at midnight. */
  day: string;
  seed: number;
};

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export const STORE_KEY = 'callout.v1.scores';
export const MAX_ENTRIES = 5000;

export const INITIAL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Three-letter words we refuse on a public screen. Short on purpose; the operator can also clear the board. */
const BLOCKED = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'SHT', 'CUM', 'DIK', 'DIC', 'COC', 'KKK', 'NIG', 'NGR', 'FAG', 'TIT', 'SEX', 'XXX', 'WTF', 'GAY', 'HOE', 'PUS', 'VAG', 'JIZ', 'POO', 'PEE']);

export function dayKey(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function sanitizeInitials(raw: string): string {
  const clean = raw.toUpperCase().split('').filter((c) => INITIAL_ALPHABET.includes(c)).join('').slice(0, 3);
  if (clean.length === 0) return '---';
  const padded = clean.padEnd(3, '-');
  return BLOCKED.has(clean) ? '***' : padded;
}

export class Leaderboard {
  constructor(private store: KeyValueStore) {}

  all(): ScoreEntry[] {
    try {
      const raw = this.store.getItem(STORE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      // A corrupt store must never take the booth down: start clean.
      return [];
    }
  }

  add(entry: ScoreEntry): ScoreEntry[] {
    const list = this.all();
    list.push({ ...entry, initials: sanitizeInitials(entry.initials) });
    // Keep the best scores if we ever hit the cap (a very long event).
    const kept = list.length > MAX_ENTRIES ? sortScores(list).slice(0, MAX_ENTRIES) : list;
    this.store.setItem(STORE_KEY, JSON.stringify(kept));
    return kept;
  }

  top(n: number, day?: string): ScoreEntry[] {
    const list = day ? this.all().filter((e) => e.day === day) : this.all();
    return sortScores(list).slice(0, n);
  }

  /** 1-based rank a score would get today (ties go to the earlier player). */
  rankFor(score: number, day: string): number {
    return this.all().filter((e) => e.day === day && e.score >= score).length + 1;
  }

  /** Share of today's runs this score beats, 0..1. */
  percentile(score: number, day: string): number {
    const today = this.all().filter((e) => e.day === day);
    if (today.length === 0) return 1;
    return today.filter((e) => e.score < score).length / today.length;
  }

  clearDay(day: string): void {
    this.store.setItem(STORE_KEY, JSON.stringify(this.all().filter((e) => e.day !== day)));
  }

  clearAll(): void {
    this.store.removeItem(STORE_KEY);
  }

  toCsv(): string {
    const rows = sortScores(this.all()).map((e) =>
      [e.day, new Date(e.at).toISOString(), e.initials, e.score, e.medianReactionMs ?? '', Math.round(e.accuracy * 100), e.title].join(','),
    );
    return ['day,time,initials,score,median_reaction_ms,accuracy_pct,title', ...rows].join('\n');
  }
}

export function sortScores(list: ScoreEntry[]): ScoreEntry[] {
  return list.slice().sort((a, b) => b.score - a.score || a.at - b.at);
}

function isEntry(x: unknown): x is ScoreEntry {
  const e = x as ScoreEntry;
  return !!e && typeof e.initials === 'string' && typeof e.score === 'number' && typeof e.day === 'string' && typeof e.at === 'number';
}

export function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}
