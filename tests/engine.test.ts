import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from '../src/engine/rng';
import { ZONES, pointInPolygon, zoneAt, randomPointIn, WORLD } from '../src/engine/map';
import { RULES, phaseAt } from '../src/engine/rules';
import { Run, median, titleFor, buildReport, type Target } from '../src/engine/run';
import { simulate, SKILLS } from '../src/engine/bot';

/** Step a run forward in 10 ms ticks. */
function advance(run: Run, from: number, to: number) {
  for (let t = from; t <= to; t += 10) run.update(t);
}

function firstCallWithTargets(seed = 42) {
  const run = new Run(seed, 0);
  advance(run, 0, 600 + RULES.spawnDelayMs + 20);
  return run;
}

describe('rng', () => {
  it('is deterministic for a seed and differs across seeds', () => {
    const a = createRng(7), b = createRng(7), c = createRng(8);
    const sa = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(sa);
    expect(c.next()).not.toEqual(sa[0]);
  });
  it('int stays in range and shuffle keeps every item', () => {
    const r = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(2, 5);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(5);
    }
    expect(r.shuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('hashSeed is stable', () => {
    expect(hashSeed('booth|2027-01-12')).toBe(hashSeed('booth|2027-01-12'));
    expect(hashSeed('a')).not.toBe(hashSeed('b'));
  });
});

describe('SKYLINE map', () => {
  it('has 8 zones with unique, short callouts', () => {
    expect(ZONES).toHaveLength(8);
    expect(new Set(ZONES.map((z) => z.call)).size).toBe(8);
    for (const z of ZONES) expect(z.call.length).toBeLessThanOrEqual(6);
  });
  it('every label sits inside its own zone and nowhere else', () => {
    for (const z of ZONES) expect(zoneAt(z.label)?.id).toBe(z.id);
  });
  it('zones never overlap (dense grid sample)', () => {
    for (let x = 0; x < WORLD.width; x += 9) {
      for (let y = WORLD.arenaTop; y < WORLD.height; y += 9) {
        const hits = ZONES.filter((z) => pointInPolygon({ x, y }, z.polygon));
        expect(hits.length).toBeLessThanOrEqual(1);
      }
    }
  });
  it('the L-shaped BRIDGE excludes its notch', () => {
    const bridge = ZONES.find((z) => z.id === 'bridge')!;
    expect(pointInPolygon({ x: 600, y: 560 }, bridge.polygon)).toBe(true);
    expect(pointInPolygon({ x: 1000, y: 560 }, bridge.polygon)).toBe(false);
  });
  it('random points stay inside the zone with a margin', () => {
    const r = createRng(3);
    for (const z of ZONES) {
      for (let i = 0; i < 200; i++) {
        const p = randomPointIn(z, r.next);
        expect(zoneAt(p)?.id).toBe(z.id);
      }
    }
  });
});

describe('phases', () => {
  it('get harder over the run', () => {
    expect(phaseAt(0).id).toBe('warmup');
    expect(phaseAt(30_000).id).toBe('mid');
    expect(phaseAt(70_000).id).toBe('clutch');
    expect(phaseAt(999_999).id).toBe('clutch');
    const t = RULES.phases.map((p) => p.timeoutMs);
    expect(t[0]).toBeGreaterThan(t[1]);
    expect(t[1]).toBeGreaterThan(t[2]);
    expect(RULES.phases[0].labels).toBe(true);
    expect(RULES.phases[1].labels).toBe(false);
  });
});

describe('Run', () => {
  it('opens with a call, then spawns targets after the read delay', () => {
    const run = new Run(1, 0);
    advance(run, 0, 600);
    expect(run.call).not.toBeNull();
    expect(run.call!.text).toMatch(/^(ONE|TWO|THREE) [A-Z]+/);
    expect(run.liveTargets()).toHaveLength(0);
    advance(run, 610, 600 + RULES.spawnDelayMs + 10);
    expect(run.liveTargets().some((t) => t.kind === 'enemy')).toBe(true);
  });

  it('enemies spawn only in the called zone; stale ones only elsewhere', () => {
    for (let seed = 1; seed < 60; seed++) {
      const run = new Run(seed, 0);
      advance(run, 0, 40_000);
      const call = run.call;
      if (!call || !call.spawned || call.rotate) continue;
      for (const t of call.targets) {
        if (t.kind === 'enemy') expect(call.zones).toContain(t.zone);
        if (t.kind === 'stale') expect(call.zones).not.toContain(t.zone);
      }
    }
  });

  it('a hit scores, a faster hit scores more, and the call clears', () => {
    const scoreAfter = (delay: number) => {
      const run = firstCallWithTargets();
      const call = run.call!;
      const now = 600 + RULES.spawnDelayMs + 20 + delay;
      for (const t of call.targets.filter((x) => x.kind === 'enemy')) run.click({ x: t.x, y: t.y }, now);
      return run;
    };
    const fast = scoreAfter(0), slow = scoreAfter(1200);
    expect(fast.stats.hits).toBeGreaterThan(0);
    expect(fast.stats.score).toBeGreaterThan(slow.stats.score);
    expect(fast.stats.cleared).toBe(1);
    expect(fast.call).toBeNull();
  });

  it('friendly fire and stale info cost points and break the streak', () => {
    const run = new Run(5, 0);
    let ally: Target | undefined, stale: Target | undefined;
    for (let t = 0; t < 60_000 && !(ally && stale); t += 10) {
      run.update(t);
      ally ??= run.liveTargets().find((x) => x.kind === 'ally');
      stale ??= run.liveTargets().find((x) => x.kind === 'stale');
      if (ally?.alive) {
        run.stats.score = 1000;
        run.stats.streak = 4;
        run.click({ x: ally.x, y: ally.y }, t);
        expect(run.stats.friendlyFire).toBe(1);
        expect(run.stats.score).toBe(1000 + RULES.score.friendlyFire);
        expect(run.stats.streak).toBe(0);
      }
      if (stale?.alive) {
        const before = run.stats.score;
        run.click({ x: stale.x, y: stale.y }, t);
        expect(run.stats.staleHits).toBe(1);
        expect(run.stats.score).toBe(Math.max(0, before + RULES.score.staleInfo));
      }
    }
    expect(ally && stale).toBeTruthy();
  });

  it('score never goes below zero', () => {
    const run = new Run(5, 0);
    for (let t = 0; t < 60_000; t += 10) {
      run.update(t);
      const bad = run.liveTargets().find((x) => x.kind !== 'enemy');
      if (bad) run.click({ x: bad.x, y: bad.y }, t);
      expect(run.stats.score).toBeGreaterThanOrEqual(0);
    }
  });

  it('clicking empty space is a whiff, not a penalty', () => {
    const run = firstCallWithTargets();
    run.click({ x: 5, y: 5 }, 1000);
    expect(run.stats.whiffs).toBe(1);
    expect(run.stats.score).toBe(0);
  });

  it('an ignored call times out and counts misses', () => {
    const run = new Run(9, 0);
    advance(run, 0, 600 + RULES.phases[0].timeoutMs + 20);
    expect(run.stats.misses).toBeGreaterThan(0);
  });

  it('rotate calls turn old enemies stale and move the call', () => {
    let found = false;
    for (let seed = 1; seed < 200 && !found; seed++) {
      const run = new Run(seed, 0);
      for (let t = 0; t < RULES.runMs && !found; t += 10) {
        run.update(t);
        const c = run.call;
        if (c?.rotate?.done) {
          found = true;
          expect(c.text).toMatch(/^ROTATE /);
          expect(c.zones).toEqual([c.rotate.to]);
          for (const tg of c.targets.filter((x) => x.alive && x.kind === 'enemy')) expect(tg.zone).toBe(c.rotate.to);
          expect(c.infoAt).toBeGreaterThanOrEqual(c.rotate.at);
        }
      }
    }
    expect(found).toBe(true);
  });

  it('ends after the run time and ignores input afterwards', () => {
    const run = new Run(3, 0);
    advance(run, 0, RULES.runMs + 20);
    expect(run.finished).toBe(true);
    expect(run.call).toBeNull();
    run.click({ x: 500, y: 500 }, RULES.runMs + 100);
    expect(run.stats.whiffs).toBe(0);
    expect(run.takeEvents().some((e) => e.type === 'end')).toBe(true);
  });

  it('the same seed and the same inputs replay to the same score', () => {
    const a = simulate(SKILLS.regular, 1234).report();
    const b = simulate(SKILLS.regular, 1234).report();
    expect(a).toEqual(b);
  });
});

describe('skill separation (calibration)', () => {
  it('better players score higher on average, and titles follow', () => {
    const avg = (skill: keyof typeof SKILLS) => {
      let sum = 0;
      for (let i = 1; i <= 30; i++) sum += simulate(SKILLS[skill], i * 101, i).report().score;
      return sum / 30;
    };
    const casual = avg('casual'), regular = avg('regular'), pro = avg('pro');
    expect(regular).toBeGreaterThan(casual * 1.5);
    expect(pro).toBeGreaterThan(regular * 1.5);
    expect(titleFor(pro)).not.toBe(titleFor(casual));
  });
});

describe('report', () => {
  it('median handles empty, odd and even lists', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(3);
  });
  it('reaction times are whole milliseconds even with a fractional browser clock', () => {
    const run = new Run(11, 0.37);
    let t = 0.37;
    while (run.stats.hits < 3 && t < 30_000) {
      t += 16.6667;
      run.update(t);
      const e = run.liveTargets().find((x) => x.kind === 'enemy');
      if (e) run.click({ x: e.x, y: e.y }, t);
    }
    expect(run.stats.hits).toBeGreaterThanOrEqual(3);
    for (const ms of run.stats.reactionsMs) expect(Number.isInteger(ms)).toBe(true);
    expect(Number.isInteger(run.report().medianReactionMs)).toBe(true);
    expect(median([1.4, 2.2])).toBe(2);
  });
  it('accuracy and recall are 0..1 and safe on an empty run', () => {
    const r = new Run(1, 0).report();
    expect(r.accuracy).toBe(0);
    expect(r.recall).toBe(0);
    const s = simulate(SKILLS.pro, 77).report();
    expect(s.accuracy).toBeGreaterThan(0.8);
    expect(s.accuracy).toBeLessThanOrEqual(1);
    expect(s.recall).toBeGreaterThan(0.5);
  });
  it('buildReport titles a zero score STATIC', () => {
    expect(buildReport(new Run(1, 0).stats).title).toBe('STATIC');
  });
});
