import { createRng } from './rng';
import { Run } from './run';
import { RULES } from './rules';

/**
 * A simulated player. Used three ways: unit tests, score calibration (what does an average
 * fan score?), and the self-playing demo on the attract screen.
 */
export type BotSkill = {
  /** Time to read the call and find the zone, ms. */
  readMs: number;
  /** Extra time per target after the first, ms. */
  perTargetMs: number;
  /** Random spread added to each reaction, ms. */
  jitterMs: number;
  /** Chance of clicking a stale or friendly target instead of reading the call. */
  confusion: number;
  /** Chance of not knowing the zone once labels are hidden (then the bot waits it out). */
  forgetsMap: number;
};

export const SKILLS = {
  casual: { readMs: 900, perTargetMs: 450, jitterMs: 500, confusion: 0.18, forgetsMap: 0.35 },
  regular: { readMs: 650, perTargetMs: 330, jitterMs: 300, confusion: 0.08, forgetsMap: 0.15 },
  pro: { readMs: 430, perTargetMs: 230, jitterMs: 160, confusion: 0.02, forgetsMap: 0.03 },
} satisfies Record<string, BotSkill>;

export type BotDriver = { tick(run: Run, now: number): void };

export function createBot(skill: BotSkill, seed: number): BotDriver {
  const r = createRng(seed ^ 0x9e3779b9);
  let planned: { callId: number; infoAt: number; times: number[]; blank: boolean; confusedAt: number | null } | null = null;
  return {
    tick(run, now) {
      const call = run.call;
      if (!call) return;
      if (!planned || planned.callId !== call.id || planned.infoAt !== call.infoAt) {
        const blank = !run.phase.labels && r.next() < skill.forgetsMap;
        const first = call.infoAt + skill.readMs + r.next() * skill.jitterMs;
        const times = [0, 1, 2, 3, 4].map((i) => first + i * (skill.perTargetMs + r.next() * skill.jitterMs * 0.5));
        const confusedAt = r.next() < skill.confusion ? first - 120 : null;
        planned = { callId: call.id, infoAt: call.infoAt, times, blank, confusedAt };
      }
      const alive = run.liveTargets();
      if (planned.confusedAt !== null && now >= planned.confusedAt) {
        const wrong = alive.find((t) => t.kind !== 'enemy');
        planned.confusedAt = null;
        if (wrong) {
          run.click({ x: wrong.x, y: wrong.y }, now);
          return;
        }
      }
      if (planned.blank) return;
      const enemies = alive.filter((t) => t.kind === 'enemy' && t.spawnAt <= now);
      const done = call.targets.filter((t) => t.kind === 'enemy' && !t.alive).length;
      if (enemies.length > 0 && now >= planned.times[Math.min(done, planned.times.length - 1)]) {
        run.click({ x: enemies[0].x, y: enemies[0].y }, now);
      }
    },
  };
}

/** Plays a whole run at a fixed 60 Hz step without a browser. */
export function simulate(skill: BotSkill, seed: number, botSeed = seed): Run {
  const run = new Run(seed, 0);
  const bot = createBot(skill, botSeed);
  for (let t = 0; t <= RULES.runMs + 50 && !run.finished; t += 1000 / 60) {
    run.update(t);
    bot.tick(run, t);
  }
  return run;
}
