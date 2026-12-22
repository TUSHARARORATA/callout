import { describe, expect, it } from 'vitest';
import { Booth } from '../src/engine/booth';
import { Leaderboard, memoryStore, sanitizeInitials, dayKey, STORE_KEY, MAX_ENTRIES, type ScoreEntry } from '../src/engine/leaderboard';
import { RULES } from '../src/engine/rules';
import { createBot, SKILLS } from '../src/engine/bot';

const DAY0 = new Date(2027, 0, 12, 10, 0, 0).getTime();

function entry(score: number, at: number, initials = 'ABC'): ScoreEntry {
  return { initials, score, medianReactionMs: 500, accuracy: 0.9, title: 'X', at, day: dayKey(at), seed: 1 };
}

describe('Leaderboard', () => {
  it('sorts by score, ties go to the earlier run', () => {
    const b = new Leaderboard(memoryStore());
    b.add(entry(100, DAY0 + 2, 'BBB'));
    b.add(entry(300, DAY0 + 1, 'AAA'));
    b.add(entry(100, DAY0 + 1, 'CCC'));
    expect(b.top(10).map((e) => e.initials)).toEqual(['AAA', 'CCC', 'BBB']);
  });
  it("today's board excludes yesterday", () => {
    const b = new Leaderboard(memoryStore());
    b.add(entry(999, DAY0 - 86_400_000));
    b.add(entry(10, DAY0));
    expect(b.top(10, dayKey(DAY0)).map((e) => e.score)).toEqual([10]);
    expect(b.top(10).map((e) => e.score)).toEqual([999, 10]);
  });
  it('rank and percentile', () => {
    const b = new Leaderboard(memoryStore());
    [100, 200, 300].forEach((s, i) => b.add(entry(s, DAY0 + i)));
    const d = dayKey(DAY0);
    expect(b.rankFor(250, d)).toBe(2);
    expect(b.rankFor(50, d)).toBe(4);
    expect(b.percentile(250, d)).toBeCloseTo(2 / 3);
    expect(b.percentile(5, dayKey(DAY0 + 10 * 86_400_000))).toBe(1);
  });
  it('survives a corrupt store', () => {
    const s = memoryStore();
    s.setItem(STORE_KEY, '{not json');
    const b = new Leaderboard(s);
    expect(b.all()).toEqual([]);
    b.add(entry(5, DAY0));
    expect(b.all()).toHaveLength(1);
  });
  it('caps stored entries and keeps the best', () => {
    const b = new Leaderboard(memoryStore());
    const list = Array.from({ length: MAX_ENTRIES }, (_, i) => entry(i, DAY0 + i));
    (b as unknown as { store: { setItem(k: string, v: string): void } }).store.setItem(STORE_KEY, JSON.stringify(list));
    b.add(entry(1_000_000, DAY0 + 999_999));
    const all = b.all();
    expect(all).toHaveLength(MAX_ENTRIES);
    expect(all.some((e) => e.score === 0)).toBe(false);
    expect(b.top(1)[0].score).toBe(1_000_000);
  });
  it('clears a day, clears all, and exports CSV', () => {
    const b = new Leaderboard(memoryStore());
    b.add(entry(1, DAY0));
    b.add(entry(2, DAY0 + 86_400_000));
    b.clearDay(dayKey(DAY0));
    expect(b.all().map((e) => e.score)).toEqual([2]);
    expect(b.toCsv().split('\n')[0]).toBe('day,time,initials,score,median_reaction_ms,accuracy_pct,title');
    b.clearAll();
    expect(b.all()).toEqual([]);
  });
  it('sanitizes initials and blocks rude ones', () => {
    expect(sanitizeInitials('ab')).toBe('AB-');
    expect(sanitizeInitials('a!b@c#d')).toBe('ABC');
    expect(sanitizeInitials('')).toBe('---');
    expect(sanitizeInitials('ass')).toBe('***');
  });
});

/** Drive a booth with a simulated player at 60 Hz. */
function playSession(booth: Booth, start: number, skill = SKILLS.regular, seed = 1) {
  let now = start;
  booth.press(now);
  const bot = createBot(skill, seed);
  const step = 1000 / 60;
  while (booth.screen.kind === 'countdown' || booth.screen.kind === 'playing') {
    now += step;
    booth.update(now);
    const s = booth.screen;
    if (s.kind === 'playing') {
      const before = s.run.stats.hits + s.run.stats.friendlyFire + s.run.stats.staleHits + s.run.stats.whiffs;
      bot.tick(s.run, now);
      const after = s.run.stats.hits + s.run.stats.friendlyFire + s.run.stats.staleHits + s.run.stats.whiffs;
      if (after !== before) s.run.lastInputAt = now;
    }
  }
  return now;
}

describe('Booth loop', () => {
  const opts = { dailySeed: false, eventName: 'test', topN: 10 };

  it('runs the whole loop: attract -> countdown -> play -> results -> initials -> attract, and saves', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), opts, DAY0, () => 77);
    expect(booth.screen.kind).toBe('attract');
    let now = playSession(booth, DAY0);
    expect(booth.screen.kind).toBe('results');
    const res = booth.screen;
    if (res.kind !== 'results') throw new Error();
    expect(res.qualifies).toBe(true);
    expect(res.rank).toBe(1);
    booth.press(now + 100); // the stray click from the run is ignored
    expect(booth.screen.kind).toBe('results');
    now += 2000;
    booth.press(now);
    expect(booth.screen.kind).toBe('initials');
    booth.letter(2, now); // C
    booth.confirmLetter(now);
    booth.letter(-1, now); // 9
    booth.confirmLetter(now);
    booth.confirmLetter(now); // A
    expect(booth.screen.kind).toBe('attract');
    const top = booth.board.top(1)[0];
    expect(top.initials).toBe('C9A');
    expect(top.score).toBe(res.report.score);
    expect(booth.takeEvents().some((e) => e.type === 'saved')).toBe(true);
  });

  it('an unattended results screen saves and falls back to attract on its own', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), opts, DAY0);
    const now = playSession(booth, DAY0);
    booth.update(now + RULES.resultsMs + 1);
    expect(booth.screen.kind).toBe('attract');
    expect(booth.board.all()[0].initials).toBe('---');
  });

  it('a half-typed name is saved when the initials screen times out', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), opts, DAY0);
    let now = playSession(booth, DAY0);
    now += 2000;
    booth.press(now);
    booth.letter(1, now);
    booth.confirmLetter(now);
    booth.update(now + RULES.initialsMs + 1);
    expect(booth.screen.kind).toBe('attract');
    expect(booth.board.all()[0].initials).toBe('B--');
  });

  it('a player who walks away mid-run is aborted and nothing is saved', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), opts, DAY0);
    booth.press(DAY0);
    let now = DAY0;
    while (booth.screen.kind !== 'attract' || now === DAY0) {
      now += 50;
      booth.update(now);
      if (now - DAY0 > RULES.runMs) break;
    }
    expect(booth.screen.kind).toBe('attract');
    expect(booth.takeEvents().some((e) => e.type === 'aborted')).toBe(true);
    expect(booth.board.all()).toHaveLength(0);
  });

  it('a score outside the top N goes straight back to attract', () => {
    const board = new Leaderboard(memoryStore());
    for (let i = 0; i < 3; i++) board.add(entry(1_000_000 + i, DAY0 - 1000 + i));
    const booth = new Booth(board, { ...opts, topN: 3 }, DAY0);
    const now = playSession(booth, DAY0, SKILLS.casual);
    const s = booth.screen;
    expect(s.kind === 'results' && !s.qualifies).toBe(true);
    booth.update(now + RULES.resultsMs + 1);
    expect(booth.screen.kind).toBe('attract');
    expect(board.all()).toHaveLength(3);
  });

  it('daily seed: everyone gets the same calls today, different tomorrow', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), { ...opts, dailySeed: true }, DAY0);
    expect(booth.seedFor(DAY0)).toBe(booth.seedFor(DAY0 + 3_600_000));
    expect(booth.seedFor(DAY0)).not.toBe(booth.seedFor(DAY0 + 86_400_000));
  });

  it('100 back-to-back sessions leave no state behind (clean reset)', () => {
    const booth = new Booth(new Leaderboard(memoryStore()), opts, DAY0);
    let now = DAY0;
    for (let i = 0; i < 100; i++) {
      now = playSession(booth, now + 10, i % 3 === 0 ? SKILLS.casual : SKILLS.regular, i + 1);
      booth.update(now + RULES.resultsMs + 1);
      now += RULES.resultsMs + 1;
      expect(booth.screen.kind).toBe('attract');
      booth.takeEvents();
    }
    expect(booth.sessions).toBe(100);
    expect(booth.board.all().length).toBeGreaterThan(0);
    // A fresh run after 100 sessions starts from zero.
    booth.press(now + 1);
    booth.update(now + 1 + RULES.countdownMs);
    const s = booth.screen;
    if (s.kind !== 'playing') throw new Error('expected playing');
    expect(s.run.stats.score).toBe(0);
    expect(s.run.stats.calls).toBe(0);
  });
});
