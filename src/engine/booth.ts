import { Run, type RunReport } from './run';
import { RULES } from './rules';
import { Leaderboard, dayKey, INITIAL_ALPHABET, type ScoreEntry } from './leaderboard';
import { hashSeed } from './rng';
import type { Point } from './map';

/**
 * The booth loop: attract -> countdown -> playing -> results -> (initials) -> attract.
 * Every screen has a timeout, so an unattended kiosk always falls back to attract mode
 * and the next fan starts from a clean state.
 */
export type BoothScreen =
  | { kind: 'attract'; since: number }
  | { kind: 'countdown'; since: number; seed: number }
  | { kind: 'playing'; since: number; run: Run }
  | { kind: 'results'; since: number; report: RunReport; seed: number; rank: number; percentile: number; qualifies: boolean }
  | { kind: 'initials'; since: number; report: RunReport; seed: number; letters: number[]; slot: number };

export type BoothEvent =
  | { type: 'screen'; screen: BoothScreen['kind'] }
  | { type: 'saved'; entry: ScoreEntry }
  | { type: 'aborted'; reason: 'idle' };

export type BoothOptions = {
  /** Same seed for everyone today = a fair daily challenge. Otherwise each run gets its own seed. */
  dailySeed: boolean;
  eventName: string;
  topN: number;
};

export class Booth {
  screen: BoothScreen;
  sessions = 0;
  private events: BoothEvent[] = [];

  constructor(
    readonly board: Leaderboard,
    public options: BoothOptions,
    now: number,
    private randomSeed: () => number = () => (Math.random() * 2 ** 32) >>> 0,
  ) {
    this.screen = { kind: 'attract', since: now };
  }

  takeEvents(): BoothEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  seedFor(now: number): number {
    return this.options.dailySeed ? hashSeed(`${this.options.eventName}|${dayKey(now)}`) : this.randomSeed();
  }

  /** Single "primary action" (mouse click anywhere, Space or Enter). The game needs nothing else. */
  press(now: number, at?: Point): void {
    const s = this.screen;
    switch (s.kind) {
      case 'attract':
        this.go({ kind: 'countdown', since: now, seed: this.seedFor(now) });
        break;
      case 'playing':
        if (at) s.run.click(at, now);
        break;
      case 'results':
        // Ignore the click that ended the run (players keep clicking): wait a moment first.
        if (now - s.since < 1200) return;
        if (s.qualifies) this.go({ kind: 'initials', since: now, report: s.report, seed: s.seed, letters: [0, 0, 0], slot: 0 });
        else this.go({ kind: 'attract', since: now });
        break;
      default:
        break;
    }
  }

  /** Mouse-only initials: up/down change the letter in the current slot, OK moves on. */
  letter(delta: number, now: number): void {
    const s = this.screen;
    if (s.kind !== 'initials') return;
    const n = INITIAL_ALPHABET.length;
    s.letters[s.slot] = (s.letters[s.slot] + delta + n) % n;
    s.since = now; // activity keeps the screen open
  }

  confirmLetter(now: number): void {
    const s = this.screen;
    if (s.kind !== 'initials') return;
    if (s.slot < 2) {
      s.slot++;
      s.since = now;
      return;
    }
    this.save(s.report, s.seed, s.letters.map((i) => INITIAL_ALPHABET[i]).join(''), now);
  }

  update(now: number): void {
    const s = this.screen;
    switch (s.kind) {
      case 'countdown':
        if (now - s.since >= RULES.countdownMs) {
          this.sessions++;
          this.go({ kind: 'playing', since: now, run: new Run(s.seed, now) });
        }
        break;
      case 'playing': {
        s.run.update(now);
        if (now - s.run.lastInputAt >= RULES.idleAbortMs && !s.run.finished) {
          this.events.push({ type: 'aborted', reason: 'idle' });
          this.go({ kind: 'attract', since: now });
          break;
        }
        if (s.run.finished) {
          const report = s.run.report();
          const day = dayKey(now);
          const rank = this.board.rankFor(report.score, day);
          this.go({
            kind: 'results',
            since: now,
            report,
            seed: s.run.seed,
            rank,
            percentile: this.board.percentile(report.score, day),
            qualifies: report.score > 0 && rank <= this.options.topN,
          });
        }
        break;
      }
      case 'results':
        if (now - s.since >= RULES.resultsMs) {
          // Walked away from a top score: still record it, so the board stays honest.
          if (s.qualifies) this.save(s.report, s.seed, '', now);
          else this.go({ kind: 'attract', since: now });
        }
        break;
      case 'initials':
        if (now - s.since >= RULES.initialsMs) {
          const typed = s.letters.slice(0, s.slot).map((i) => INITIAL_ALPHABET[i]).join('');
          this.save(s.report, s.seed, typed, now);
        }
        break;
      default:
        break;
    }
  }

  /** Operator escape hatch: drop whatever is happening and go back to attract. */
  reset(now: number): void {
    this.go({ kind: 'attract', since: now });
  }

  private save(report: RunReport, seed: number, initials: string, now: number): void {
    const entry: ScoreEntry = {
      initials,
      score: report.score,
      medianReactionMs: report.medianReactionMs,
      accuracy: report.accuracy,
      title: report.title,
      at: now,
      day: dayKey(now),
      seed,
    };
    const saved = this.board.add(entry);
    this.events.push({ type: 'saved', entry: saved.find((e) => e.at === now && e.score === report.score) ?? entry });
    this.go({ kind: 'attract', since: now });
  }

  private go(screen: BoothScreen): void {
    this.screen = screen;
    this.events.push({ type: 'screen', screen: screen.kind });
  }
}
