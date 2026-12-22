/** All tuning numbers in one place, so the game can be balanced without touching logic. */
export const RULES = {
  /** Length of one run. Countdown and results come on top, so a fan is done in under 2 minutes. */
  runMs: 75_000,
  countdownMs: 3_000,
  /** Gap between one call ending and the next call starting. */
  gapMs: 280,
  /** If nobody clicks for this long during a run, the player has walked away: abort and reset. */
  idleAbortMs: 15_000,
  /** Results screen returns to attract mode on its own (keeps the line moving). */
  resultsMs: 14_000,
  initialsMs: 20_000,
  phases: [
    // WARM-UP: labels on, called zone flashes, one enemy, little noise.
    { id: 'warmup', label: 'WARM-UP', untilMs: 20_000, labels: true, flash: true, enemies: [1, 1], stale: [0, 1], allies: [0, 1], split: 0, rotate: 0, timeoutMs: 2_400, multiplier: 1 },
    // MID-ROUND: labels gone. You have to know the map now.
    { id: 'mid', label: 'MID-ROUND', untilMs: 50_000, labels: false, flash: false, enemies: [1, 2], stale: [1, 2], allies: [1, 1], split: 0.3, rotate: 0, timeoutMs: 2_100, multiplier: 1.25 },
    // CLUTCH: faster, more noise, and calls that change mid-sentence.
    { id: 'clutch', label: 'CLUTCH', untilMs: 75_000, labels: false, flash: false, enemies: [1, 3], stale: [1, 3], allies: [1, 2], split: 0.35, rotate: 0.3, timeoutMs: 1_800, multiplier: 1.5 },
  ],
  /** Targets appear this long after the call, so reading the call comes first. */
  spawnDelayMs: 320,
  /** A rotate call switches to the new zone after this long. */
  rotateAfterMs: 650,
  targetRadius: 30,
  score: {
    hitBase: 100,
    speedBonusMax: 150,
    streakStep: 0.1,
    streakCap: 10,
    friendlyFire: -150,
    staleInfo: -60,
  },
} as const;

export type PhaseRule = (typeof RULES.phases)[number];
export type PhaseId = PhaseRule['id'];

export function phaseAt(elapsedMs: number): PhaseRule {
  return RULES.phases.find((p) => elapsedMs < p.untilMs) ?? RULES.phases[RULES.phases.length - 1];
}
