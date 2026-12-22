import { createRng, type Rng } from './rng';
import { ZONES, zoneById, randomPointIn, type Point, type ZoneId } from './map';
import { RULES, phaseAt, type PhaseRule, type PhaseId } from './rules';

export type TargetKind = 'enemy' | 'stale' | 'ally';
export type Target = {
  id: number;
  kind: TargetKind;
  zone: ZoneId;
  x: number;
  y: number;
  spawnAt: number;
  alive: boolean;
};

export type Call = {
  id: number;
  phase: PhaseId;
  /** Text on the comms banner right now. Changes once on a rotate call. */
  text: string;
  /** Zones that count right now. */
  zones: ZoneId[];
  startAt: number;
  /** Time the current "real" information was given (start, or the rotate moment). Reaction time is measured from here. */
  infoAt: number;
  endsAt: number;
  rotate?: { to: ZoneId; at: number; done: boolean; text: string };
  plan: { enemies: Partial<Record<ZoneId, number>>; stale: number; allies: number };
  spawned: boolean;
  targets: Target[];
};

export type RunEvent =
  | { type: 'phase'; phase: PhaseRule; at: number }
  | { type: 'call'; call: Call; at: number }
  | { type: 'rotate'; call: Call; at: number }
  | { type: 'hit'; target: Target; points: number; reactionMs: number; streak: number; at: number }
  | { type: 'friendly'; target: Target; points: number; at: number }
  | { type: 'stale'; target: Target; points: number; at: number }
  | { type: 'whiff'; at: number; x: number; y: number }
  | { type: 'cleared'; call: Call; at: number }
  | { type: 'missed'; call: Call; count: number; at: number }
  | { type: 'end'; at: number };

export type RunStats = {
  score: number;
  hits: number;
  misses: number;
  friendlyFire: number;
  staleHits: number;
  whiffs: number;
  calls: number;
  cleared: number;
  /** Calls made when the map labels were hidden, and how many of those were cleared. Measures map recall. */
  blindCalls: number;
  blindCleared: number;
  streak: number;
  bestStreak: number;
  reactionsMs: number[];
};

export type RunReport = {
  score: number;
  medianReactionMs: number | null;
  accuracy: number;
  recall: number;
  bestStreak: number;
  hits: number;
  misses: number;
  friendlyFire: number;
  staleHits: number;
  calls: number;
  cleared: number;
  title: string;
};

const COUNT_WORD = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR'];

/** Calibrated against simulated players (tests/calibration): casual ~8.6k, regular ~22k, pro ~52k median. */
export const TITLES: readonly { min: number; title: string }[] = [
  { min: 0, title: 'STATIC' },
  { min: 5000, title: 'LISTENER' },
  { min: 12000, title: 'ENTRY' },
  { min: 22000, title: 'SHOTCALLER' },
  { min: 35000, title: 'IGL' },
  { min: 48000, title: 'SKY CAPTAIN' },
];

export function titleFor(score: number): string {
  let t = TITLES[0].title;
  for (const row of TITLES) if (score >= row.min) t = row.title;
  return t;
}

/** One 75-second run. Pure logic: time is passed in, nothing touches the DOM, so it is fully unit-testable. */
export class Run {
  readonly seed: number;
  readonly startAt: number;
  readonly stats: RunStats = {
    score: 0, hits: 0, misses: 0, friendlyFire: 0, staleHits: 0, whiffs: 0,
    calls: 0, cleared: 0, blindCalls: 0, blindCleared: 0, streak: 0, bestStreak: 0, reactionsMs: [],
  };
  call: Call | null = null;
  phase: PhaseRule;
  finished = false;
  lastInputAt: number;
  private rng: Rng;
  private nextCallAt: number;
  private ids = 0;
  private events: RunEvent[] = [];

  constructor(seed: number, startAt: number) {
    this.seed = seed;
    this.startAt = startAt;
    this.rng = createRng(seed);
    this.phase = RULES.phases[0];
    this.nextCallAt = startAt + 600;
    this.lastInputAt = startAt;
    this.events.push({ type: 'phase', phase: this.phase, at: startAt });
  }

  elapsed(now: number): number {
    return Math.max(0, now - this.startAt);
  }

  remainingMs(now: number): number {
    return Math.max(0, RULES.runMs - this.elapsed(now));
  }

  /** Drain events produced since the last call (renderer, audio and live board consume these). */
  takeEvents(): RunEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  liveTargets(): Target[] {
    return this.call?.targets.filter((t) => t.alive) ?? [];
  }

  update(now: number): void {
    if (this.finished) return;
    if (this.elapsed(now) >= RULES.runMs) {
      this.finish(now);
      return;
    }
    const phase = phaseAt(this.elapsed(now));
    if (phase.id !== this.phase.id) {
      this.phase = phase;
      this.events.push({ type: 'phase', phase, at: now });
    }
    const call = this.call;
    if (!call) {
      if (now >= this.nextCallAt) this.startCall(now);
      return;
    }
    if (!call.spawned && now >= call.startAt + RULES.spawnDelayMs) this.spawn(call, now);
    if (call.rotate && !call.rotate.done && now >= call.rotate.at) this.doRotate(call, now);
    if (now >= call.endsAt) this.endCall(call, now, false);
  }

  click(p: Point, now: number): void {
    if (this.finished) return;
    this.lastInputAt = now;
    const hitR = RULES.targetRadius * 1.3;
    let best: Target | undefined;
    let bestD = Infinity;
    for (const t of this.liveTargets()) {
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d <= hitR && d < bestD) {
        best = t;
        bestD = d;
      }
    }
    const s = this.stats;
    if (!best || !this.call) {
      s.whiffs++;
      this.events.push({ type: 'whiff', at: now, x: p.x, y: p.y });
      return;
    }
    best.alive = false;
    const call = this.call;
    if (best.kind === 'enemy') {
      const reactionMs = Math.max(0, Math.round(now - call.infoAt));
      const window = call.endsAt - call.infoAt;
      const speed = Math.max(0, 1 - reactionMs / window);
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      const streakMult = 1 + Math.min(s.streak - 1, RULES.score.streakCap) * RULES.score.streakStep;
      const points = Math.round((RULES.score.hitBase + RULES.score.speedBonusMax * speed) * streakMult * this.phase.multiplier);
      s.score += points;
      s.hits++;
      s.reactionsMs.push(reactionMs);
      this.events.push({ type: 'hit', target: best, points, reactionMs, streak: s.streak, at: now });
      if (!call.targets.some((t) => t.alive && t.kind === 'enemy') && (!call.rotate || call.rotate.done)) this.endCall(call, now, true);
    } else if (best.kind === 'ally') {
      s.friendlyFire++;
      s.streak = 0;
      s.score = Math.max(0, s.score + RULES.score.friendlyFire);
      this.events.push({ type: 'friendly', target: best, points: RULES.score.friendlyFire, at: now });
    } else {
      s.staleHits++;
      s.streak = 0;
      s.score = Math.max(0, s.score + RULES.score.staleInfo);
      this.events.push({ type: 'stale', target: best, points: RULES.score.staleInfo, at: now });
    }
  }

  report(): RunReport {
    return buildReport(this.stats);
  }

  private startCall(now: number): void {
    const phase = this.phase;
    const r = this.rng;
    const ids = ZONES.map((z) => z.id);
    const enemies: Partial<Record<ZoneId, number>> = {};
    const total = r.int(phase.enemies[0], phase.enemies[1]);
    let text: string;
    let zones: ZoneId[];
    let rotate: Call['rotate'];
    const useRotate = phase.rotate > 0 && r.next() < phase.rotate;
    const useSplit = !useRotate && total >= 2 && phase.split > 0 && r.next() < phase.split;
    if (useSplit) {
      const [a, b] = r.shuffle(ids).slice(0, 2);
      const na = Math.ceil(total / 2);
      enemies[a] = na;
      enemies[b] = total - na;
      zones = [a, b];
      text = `${COUNT_WORD[na]} ${zoneById(a).call}, ${COUNT_WORD[total - na]} ${zoneById(b).call}`;
    } else if (useRotate) {
      const [from, to] = r.shuffle(ids).slice(0, 2);
      enemies[from] = total;
      zones = [from];
      text = `${COUNT_WORD[total]} ${zoneById(from).call}`;
      rotate = { to, at: now + RULES.rotateAfterMs, done: false, text: `ROTATE ${zoneById(to).call}!` };
    } else {
      const z = r.pick(ids);
      enemies[z] = total;
      zones = [z];
      text = `${COUNT_WORD[total]} ${zoneById(z).call}`;
    }
    const call: Call = {
      id: ++this.ids,
      phase: phase.id,
      text,
      zones,
      startAt: now,
      infoAt: now,
      endsAt: now + phase.timeoutMs + (rotate ? RULES.rotateAfterMs : 0),
      rotate,
      plan: { enemies, stale: r.int(phase.stale[0], phase.stale[1]), allies: r.int(phase.allies[0], phase.allies[1]) },
      spawned: false,
      targets: [],
    };
    this.call = call;
    this.stats.calls++;
    if (!phase.labels) this.stats.blindCalls++;
    this.events.push({ type: 'call', call, at: now });
  }

  private place(zone: ZoneId, taken: Target[]): Point {
    const z = zoneById(zone);
    let p = randomPointIn(z, this.rng.next);
    for (let i = 0; i < 30 && taken.some((t) => t.alive && Math.hypot(t.x - p.x, t.y - p.y) < RULES.targetRadius * 3); i++) {
      p = randomPointIn(z, this.rng.next);
    }
    return p;
  }

  private add(call: Call, kind: TargetKind, zone: ZoneId, now: number): void {
    const p = this.place(zone, call.targets);
    call.targets.push({ id: ++this.ids, kind, zone, x: p.x, y: p.y, spawnAt: now, alive: true });
  }

  private spawn(call: Call, now: number): void {
    call.spawned = true;
    for (const [zone, n] of Object.entries(call.plan.enemies) as [ZoneId, number][]) {
      for (let i = 0; i < n; i++) this.add(call, 'enemy', zone, now);
    }
    const others = ZONES.map((z) => z.id).filter((id) => !call.zones.includes(id) && id !== call.rotate?.to);
    for (let i = 0; i < call.plan.stale; i++) this.add(call, 'stale', this.rng.pick(others), now);
    const all = ZONES.map((z) => z.id);
    for (let i = 0; i < call.plan.allies; i++) this.add(call, 'ally', this.rng.pick(all), now);
  }

  private doRotate(call: Call, now: number): void {
    const rot = call.rotate!;
    rot.done = true;
    if (!call.spawned) this.spawn(call, now);
    // The old zone's info is now stale: whatever is left there must be ignored.
    for (const t of call.targets) if (t.alive && t.kind === 'enemy') t.kind = 'stale';
    const count = Object.values(call.plan.enemies).reduce((a, b) => a + (b ?? 0), 0);
    for (let i = 0; i < count; i++) this.add(call, 'enemy', rot.to, now);
    call.zones = [rot.to];
    call.text = rot.text;
    call.infoAt = now;
    this.events.push({ type: 'rotate', call, at: now });
  }

  private endCall(call: Call, now: number, cleared: boolean): void {
    const missed = call.targets.filter((t) => t.alive && t.kind === 'enemy').length;
    if (cleared) {
      this.stats.cleared++;
      if (!RULES.phases.find((p) => p.id === call.phase)!.labels) this.stats.blindCleared++;
      this.events.push({ type: 'cleared', call, at: now });
    } else {
      this.stats.misses += missed;
      if (missed > 0) this.stats.streak = 0;
      this.events.push({ type: 'missed', call, count: missed, at: now });
    }
    for (const t of call.targets) t.alive = false;
    this.call = null;
    this.nextCallAt = now + RULES.gapMs;
  }

  private finish(now: number): void {
    if (this.call) {
      for (const t of this.call.targets) t.alive = false;
      this.call = null;
    }
    this.finished = true;
    this.events.push({ type: 'end', at: now });
  }
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
}

export function buildReport(s: RunStats): RunReport {
  const attempts = s.hits + s.misses + s.friendlyFire + s.staleHits;
  return {
    score: s.score,
    medianReactionMs: median(s.reactionsMs),
    accuracy: attempts === 0 ? 0 : s.hits / attempts,
    recall: s.blindCalls === 0 ? 0 : s.blindCleared / s.blindCalls,
    bestStreak: s.bestStreak,
    hits: s.hits,
    misses: s.misses,
    friendlyFire: s.friendlyFire,
    staleHits: s.staleHits,
    calls: s.calls,
    cleared: s.cleared,
    title: titleFor(s.score),
  };
}
