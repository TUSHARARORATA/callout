import { WORLD, ZONES, zoneById, polygonBounds, type Zone, type ZoneId } from '../engine/map';
import { RULES } from '../engine/rules';
import type { Run, Target, RunEvent } from '../engine/run';
import type { BoothScreen } from '../engine/booth';
import { INITIAL_ALPHABET, type ScoreEntry } from '../engine/leaderboard';
import { targetPalette } from './palette';

export const COLORS = {
  bg0: '#050d1a',
  bg1: '#0b1f3a',
  roof: '#112847',
  roofEdge: '#2c5d92',
  detail: '#1b3a63',
  label: '#cfe6ff',
  sky: '#5fd4ff',
  enemy: '#ff4d5e',
  ally: '#46a6ff',
  gold: '#ffd166',
  text: '#eef6ff',
  dim: '#7f9cc0',
  good: '#4ef0a8',
};

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

type Floater = { x: number; y: number; text: string; color: string; born: number };
type Burst = { x: number; y: number; color: string; born: number };

/** Buttons drawn on the canvas (initials screen). Kept in world coordinates for hit testing. */
export type CanvasButton = { id: string; x: number; y: number; w: number; h: number };

/** Initials-screen button layout, independent of drawing, so a click is never lost before the first frame. */
export function initialsButtons(slot: number): CanvasButton[] {
  const x = 560 + slot * 240;
  return [
    { id: 'up', x: x - 60, y: 300, w: 120, h: 64 },
    { id: 'down', x: x - 60, y: 575, w: 120, h: 64 },
    { id: 'ok', x: 680, y: 675, w: 240, h: 80 },
  ];
}

export class Renderer {
  private floaters: Floater[] = [];
  private bursts: Burst[] = [];
  private flashZone: { id: ZoneId; at: number } | null = null;
  private shakeUntil = 0;
  private labelFadeStart: number | null = null;
  private lastPhase = '';
  reducedMotion = false;

  /** Operator option: yellow enemies and white teammates with black outlines. */
  highContrast = false;

  constructor(private ctx: CanvasRenderingContext2D) {}

  /** Feed run events to visual effects. */
  onRunEvents(events: RunEvent[], now: number) {
    for (const e of events) {
      if (e.type === 'call' || e.type === 'rotate') {
        if (e.call.phase === 'warmup') this.flashZone = { id: e.call.zones[0], at: now };
      } else if (e.type === 'hit') {
        this.bursts.push({ x: e.target.x, y: e.target.y, color: targetPalette(this.highContrast).enemy, born: now });
        this.floaters.push({ x: e.target.x, y: e.target.y - 30, text: `+${e.points}`, color: COLORS.gold, born: now });
      } else if (e.type === 'friendly') {
        this.floaters.push({ x: e.target.x, y: e.target.y - 30, text: `FRIENDLY FIRE ${e.points}`, color: targetPalette(this.highContrast).ally, born: now });
        this.shakeUntil = now + 220;
      } else if (e.type === 'stale') {
        this.floaters.push({ x: e.target.x, y: e.target.y - 30, text: `STALE INFO ${e.points}`, color: COLORS.dim, born: now });
      } else if (e.type === 'missed' && e.count > 0) {
        this.floaters.push({ x: WORLD.width / 2, y: 150, text: 'TOO SLOW', color: COLORS.dim, born: now });
      } else if (e.type === 'phase' && e.phase.id === 'mid') {
        this.labelFadeStart = now;
      }
    }
  }

  resetEffects() {
    this.floaters = [];
    this.bursts = [];
    this.flashZone = null;
    this.labelFadeStart = null;
    this.lastPhase = '';
  }

  frame(screen: BoothScreen, now: number, extra: { attractRun: Run | null; top: ScoreEntry[]; eventName: string; todayCount: number; cursor: { x: number; y: number } | null }) {
    const c = this.ctx;
    c.save();
    if (now < this.shakeUntil && !this.reducedMotion) c.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6);
    this.background(now);
    switch (screen.kind) {
      case 'attract':
        this.arena(extra.attractRun, now, true, 0.35);
        if (extra.attractRun) this.targets(extra.attractRun.liveTargets(), now, 0.35);
        this.attract(now, extra.top, extra.eventName, extra.todayCount);
        break;
      case 'countdown':
        this.arena(null, now, true, 0.6);
        this.countdown(now - screen.since);
        break;
      case 'playing':
        this.arena(screen.run, now, false, 1);
        this.targets(screen.run.liveTargets(), now, 1);
        this.effects(now);
        this.hud(screen.run, now);
        if (extra.cursor) this.crosshair(extra.cursor.x, extra.cursor.y);
        break;
      case 'results':
        this.arena(null, now, false, 0.25);
        this.results(screen, now);
        break;
      case 'initials':
        this.arena(null, now, false, 0.25);
        this.initials(screen, now);
        break;
    }
    c.restore();
  }

  /** Booth crosshair (the system cursor is hidden while playing). */
  private crosshair(x: number, y: number) {
    const c = this.ctx;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.shadowColor = '#000000';
    c.shadowBlur = 4;
    c.beginPath();
    c.moveTo(x - 18, y);
    c.lineTo(x - 6, y);
    c.moveTo(x + 6, y);
    c.lineTo(x + 18, y);
    c.moveTo(x, y - 18);
    c.lineTo(x, y - 6);
    c.moveTo(x, y + 6);
    c.lineTo(x, y + 18);
    c.stroke();
    c.fillStyle = COLORS.sky;
    c.fillRect(x - 2, y - 2, 4, 4);
    c.shadowBlur = 0;
  }

  private background(now: number) {
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, WORLD.height);
    g.addColorStop(0, COLORS.bg1);
    g.addColorStop(1, COLORS.bg0);
    c.fillStyle = g;
    c.fillRect(0, 0, WORLD.width, WORLD.height);
    // Slow drifting cloud bands: "sky's the limit".
    c.globalAlpha = 0.05;
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      const x = ((now / 90 + i * 420) % (WORLD.width + 600)) - 300;
      c.beginPath();
      c.ellipse(x, 160 + i * 150, 260, 26, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  private path(z: Zone) {
    const c = this.ctx;
    c.beginPath();
    z.polygon.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
  }

  /** The rooftops, their details and (in warm-up) their names. */
  private arena(run: Run | null, now: number, showLabels: boolean, alpha: number) {
    const c = this.ctx;
    c.globalAlpha = alpha;
    let labelAlpha = showLabels ? 1 : 0;
    if (run) {
      if (run.phase.labels) labelAlpha = 1;
      else if (this.labelFadeStart !== null) labelAlpha = Math.max(0, 1 - (now - this.labelFadeStart) / 1500);
      else labelAlpha = 0;
      if (run.phase.id !== this.lastPhase) this.lastPhase = run.phase.id;
    }
    for (const z of ZONES) {
      this.path(z);
      c.fillStyle = COLORS.roof;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = COLORS.roofEdge;
      c.stroke();
      this.details(z);
    }
    if (this.flashZone && run) {
      const t = (now - this.flashZone.at) / 500;
      if (t < 1) {
        this.path(zoneById(this.flashZone.id));
        c.fillStyle = `rgba(95, 212, 255, ${0.28 * (1 - t)})`;
        c.fill();
      }
    }
    if (labelAlpha > 0) {
      c.globalAlpha = alpha * labelAlpha;
      c.font = `800 34px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const z of ZONES) {
        c.fillStyle = 'rgba(5, 13, 26, 0.6)';
        const w = c.measureText(z.call).width + 26;
        roundRect(c, z.label.x - w / 2, z.label.y - 24, w, 48, 10);
        c.fill();
        c.fillStyle = COLORS.label;
        c.fillText(z.call, z.label.x, z.label.y + 1);
      }
    }
    c.globalAlpha = 1;
  }

  /** Simple procedural props so each rooftop is recognisable without its name. */
  private details(z: Zone) {
    const c = this.ctx;
    const b = polygonBounds(z.polygon);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    c.save();
    this.path(z);
    c.clip();
    c.strokeStyle = COLORS.detail;
    c.fillStyle = COLORS.detail;
    c.lineWidth = 6;
    switch (z.id) {
      case 'heli':
        c.beginPath();
        c.arc(cx, cy + 10, 78, 0, Math.PI * 2);
        c.stroke();
        c.font = `900 90px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('H', cx, cy + 14);
        break;
      case 'crane':
        c.beginPath();
        c.moveTo(b.minX + 40, b.maxY - 30);
        c.lineTo(b.minX + 40, b.minY + 40);
        c.lineTo(b.maxX - 30, b.minY + 40);
        c.stroke();
        for (let x = b.minX + 70; x < b.maxX - 40; x += 40) {
          c.beginPath();
          c.moveTo(x, b.minY + 40);
          c.lineTo(x + 20, b.minY + 64);
          c.lineTo(x + 40, b.minY + 40);
          c.stroke();
        }
        break;
      case 'tank':
        c.beginPath();
        c.arc(cx + 60, cy, 70, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(cx + 60, cy, 40, 0, Math.PI * 2);
        c.stroke();
        break;
      case 'sign':
        c.fillRect(b.minX + 30, b.minY + 40, b.maxX - b.minX - 60, 40);
        for (let x = b.minX + 60; x < b.maxX - 40; x += 70) c.fillRect(x, b.minY + 80, 8, 90);
        break;
      case 'vents':
        for (let y = b.minY + 40; y < b.maxY - 60; y += 110)
          for (let x = b.minX + 40; x < b.maxX - 60; x += 130) {
            c.strokeRect(x, y, 80, 60);
            c.beginPath();
            c.moveTo(x + 10, y + 20);
            c.lineTo(x + 70, y + 20);
            c.moveTo(x + 10, y + 40);
            c.lineTo(x + 70, y + 40);
            c.stroke();
          }
        break;
      case 'bridge':
        c.lineWidth = 4;
        for (let x = b.minX + 10; x < b.maxX; x += 34) {
          c.beginPath();
          c.moveTo(x, b.minY);
          c.lineTo(x, b.maxY);
          c.stroke();
        }
        break;
      case 'garden':
        // Planter boxes, each with three shrubs.
        c.lineWidth = 4;
        for (let row = 0; row < 2; row++)
          for (let col = 0; col < 3; col++) {
            const px = b.minX + 40 + col * 115;
            const py = b.minY + 35 + row * 95;
            c.strokeRect(px, py, 90, 56);
            for (let k = 0; k < 3; k++) {
              c.beginPath();
              c.arc(px + 18 + k * 27, py + 28, 11, 0, Math.PI * 2);
              c.fill();
            }
          }
        break;
      case 'stairs':
        c.lineWidth = 5;
        for (let i = 0; i < 9; i++) {
          c.beginPath();
          c.moveTo(b.minX + 40 + i * 30, b.maxY - 40 - i * 26);
          c.lineTo(b.minX + 140 + i * 30, b.maxY - 40 - i * 26);
          c.stroke();
        }
        break;
    }
    c.restore();
  }

  private targets(list: Target[], now: number, alpha: number) {
    const c = this.ctx;
    const r = RULES.targetRadius;
    const pal = targetPalette(this.highContrast);
    for (const t of list) {
      const age = Math.min(1, (now - t.spawnAt) / 140);
      const s = this.reducedMotion ? 1 : 0.4 + 0.6 * age;
      c.globalAlpha = alpha;
      c.save();
      c.translate(t.x, t.y);
      c.scale(s, s);
      if (t.kind === 'ally') {
        // Teammate: blue diamond with a tick. Shape differs from enemies, not just colour.
        c.fillStyle = pal.ally;
        c.beginPath();
        c.moveTo(0, -r - 4);
        c.lineTo(r + 4, 0);
        c.lineTo(0, r + 4);
        c.lineTo(-r - 4, 0);
        c.closePath();
        c.fill();
        if (pal.outline) {
          c.strokeStyle = pal.outline;
          c.lineWidth = pal.outlineWidth;
          c.stroke();
        }
        c.strokeStyle = pal.allyMark;
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(-10, 0);
        c.lineTo(-2, 9);
        c.lineTo(12, -9);
        c.stroke();
      } else {
        // Enemy (fresh or stale look the same: only the callout tells them apart).
        c.fillStyle = pal.enemyGlow;
        c.beginPath();
        c.arc(0, 0, r + 10, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = pal.enemy;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.fill();
        if (pal.outline) {
          c.strokeStyle = pal.outline;
          c.lineWidth = pal.outlineWidth;
          c.stroke();
        }
        c.strokeStyle = pal.enemyMark;
        c.lineWidth = 4;
        c.beginPath();
        c.arc(0, 0, r * 0.55, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.moveTo(-r * 0.9, 0);
        c.lineTo(-r * 0.3, 0);
        c.moveTo(r * 0.3, 0);
        c.lineTo(r * 0.9, 0);
        c.moveTo(0, -r * 0.9);
        c.lineTo(0, -r * 0.3);
        c.moveTo(0, r * 0.3);
        c.lineTo(0, r * 0.9);
        c.stroke();
      }
      c.restore();
    }
    c.globalAlpha = 1;
  }

  private effects(now: number) {
    const c = this.ctx;
    this.bursts = this.bursts.filter((b) => now - b.born < 380);
    for (const b of this.bursts) {
      const t = (now - b.born) / 380;
      c.strokeStyle = b.color;
      c.globalAlpha = 1 - t;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(b.x, b.y, RULES.targetRadius + t * 40, 0, Math.PI * 2);
      c.stroke();
    }
    this.floaters = this.floaters.filter((f) => now - f.born < 900);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const f of this.floaters) {
      const t = (now - f.born) / 900;
      c.globalAlpha = 1 - t;
      c.fillStyle = f.color;
      c.font = `800 30px ${FONT}`;
      c.fillText(f.text, f.x, f.y - t * 40);
    }
    c.globalAlpha = 1;
  }

  private hud(run: Run, now: number) {
    const c = this.ctx;
    c.fillStyle = 'rgba(5, 13, 26, 0.85)';
    c.fillRect(0, 0, WORLD.width, 112);
    c.fillStyle = COLORS.roofEdge;
    c.fillRect(0, 111, WORLD.width, 2);
    // Score
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.dim;
    c.font = `700 18px ${FONT}`;
    c.fillText('SCORE', 40, 38);
    c.fillStyle = COLORS.text;
    c.font = `900 50px ${FONT}`;
    c.fillText(run.stats.score.toLocaleString('en-US'), 40, 90);
    if (run.stats.streak >= 2) {
      c.fillStyle = COLORS.gold;
      c.font = `800 22px ${FONT}`;
      c.fillText(`STREAK x${run.stats.streak}`, 250, 88);
    }
    // Comms banner
    const call = run.call;
    const bw = 720;
    const bx = WORLD.width / 2 - bw / 2;
    roundRect(c, bx, 14, bw, 84, 16);
    c.fillStyle = call ? '#13355f' : '#0d2443';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = call ? COLORS.sky : COLORS.detail;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (call) {
      c.fillStyle = COLORS.sky;
      c.font = `700 16px ${FONT}`;
      c.fillText('TEAMMATE', WORLD.width / 2, 32);
      c.fillStyle = COLORS.text;
      c.font = `900 42px ${FONT}`;
      c.fillText(call.text, WORLD.width / 2, 66);
      // time left on this call
      const left = Math.max(0, (call.endsAt - now) / (call.endsAt - call.startAt));
      c.fillStyle = left < 0.3 ? COLORS.enemy : COLORS.sky;
      c.fillRect(bx + 16, 90, (bw - 32) * left, 4);
    } else {
      c.fillStyle = COLORS.dim;
      c.font = `700 22px ${FONT}`;
      c.fillText('listening…', WORLD.width / 2, 58);
    }
    // Timer and phase
    const remain = run.remainingMs(now) / 1000;
    c.textAlign = 'right';
    c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.dim;
    c.font = `700 18px ${FONT}`;
    c.fillText(run.phase.label + (run.phase.multiplier > 1 ? `  x${run.phase.multiplier}` : ''), WORLD.width - 40, 38);
    c.fillStyle = remain < 10 ? COLORS.enemy : COLORS.text;
    c.font = `900 50px ${FONT}`;
    c.fillText(remain.toFixed(1), WORLD.width - 40, 90);
    // Phase banner when labels vanish
    if (this.labelFadeStart !== null && now - this.labelFadeStart < 2200 && run.phase.id === 'mid') {
      this.banner('NAMES ARE GONE — KNOW YOUR MAP', now - this.labelFadeStart);
    }
    if (run.phase.id === 'clutch' && run.elapsed(now) - 50_000 < 2200) this.banner('CLUTCH — CALLS CAN CHANGE', run.elapsed(now) - 50_000);
  }

  private banner(text: string, age: number) {
    const c = this.ctx;
    c.globalAlpha = Math.min(1, (2200 - age) / 400);
    c.fillStyle = 'rgba(5,13,26,0.8)';
    c.fillRect(0, 420, WORLD.width, 90);
    c.fillStyle = COLORS.gold;
    c.font = `900 46px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, WORLD.width / 2, 466);
    c.globalAlpha = 1;
  }

  private panel(x: number, y: number, w: number, h: number) {
    const c = this.ctx;
    roundRect(c, x, y, w, h, 22);
    c.fillStyle = 'rgba(8, 22, 42, 0.92)';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = COLORS.roofEdge;
    c.stroke();
  }

  private attract(now: number, top: ScoreEntry[], eventName: string, todayCount: number) {
    const c = this.ctx;
    this.panel(300, 150, 1000, 600);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.sky;
    c.font = `700 22px ${FONT}`;
    c.fillText(`${eventName.toUpperCase()} · ESPORTS BOOTH CHALLENGE`, 800, 215);
    c.fillStyle = COLORS.text;
    c.font = `900 120px ${FONT}`;
    c.fillText('CALLOUT', 800, 330);
    c.fillStyle = COLORS.label;
    c.font = `600 30px ${FONT}`;
    c.fillText('Read the call. Find the spot. Clutch it.', 800, 380);
    // How to play, three icons
    const items: [string, string, 'enemy' | 'ally' | 'map'][] = [
      ['Enemy in the CALLED zone', 'click it, fast', 'enemy'],
      ['Teammate', "don't shoot", 'ally'],
      ['Zone names vanish at 20s', 'learn the map', 'map'],
    ];
    items.forEach(([a, b, kind], i) => {
      const x = 470 + i * 330;
      const y = 470;
      if (kind === 'map') {
        c.strokeStyle = COLORS.roofEdge;
        c.lineWidth = 3;
        c.strokeRect(x - 30, y - 24, 60, 48);
        c.fillStyle = COLORS.label;
        c.font = `800 16px ${FONT}`;
        c.fillText('HELI', x, y + 6);
      } else {
        this.targets([{ id: -1, kind, zone: 'heli', x, y, spawnAt: -1e9, alive: true }], now, 1);
      }
      c.fillStyle = COLORS.text;
      c.font = `700 22px ${FONT}`;
      c.textAlign = 'center';
      c.fillText(a, x, y + 66);
      c.fillStyle = COLORS.dim;
      c.font = `600 20px ${FONT}`;
      c.fillText(b, x, y + 94);
    });
    const pulse = this.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(now / 260);
    c.globalAlpha = pulse;
    c.fillStyle = COLORS.gold;
    c.font = `900 44px ${FONT}`;
    c.fillText('CLICK TO PLAY', 800, 660);
    c.globalAlpha = 1;
    c.fillStyle = COLORS.dim;
    c.font = `600 20px ${FONT}`;
    const best = top[0] ? `Today's best: ${top[0].initials} ${top[0].score.toLocaleString('en-US')}` : 'Be the first on today\'s board';
    c.fillText(`75 seconds · mouse only · ${best} · ${todayCount} runs today`, 800, 715);
  }

  private countdown(age: number) {
    const c = this.ctx;
    const n = Math.ceil((RULES.countdownMs - age) / 1000);
    this.panel(380, 230, 840, 440);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = COLORS.gold;
    c.font = `900 200px ${FONT}`;
    c.fillText(n > 0 ? String(n) : 'GO', 800, 420);
    c.fillStyle = COLORS.text;
    c.font = `700 30px ${FONT}`;
    c.fillText('Shoot only the enemies in the zone your teammate calls.', 800, 580);
    c.fillStyle = COLORS.dim;
    c.font = `600 24px ${FONT}`;
    c.fillText('Enemies anywhere else are old info. Blue diamonds are your team.', 800, 625);
  }

  private results(s: Extract<BoothScreen, { kind: 'results' }>, now: number) {
    const c = this.ctx;
    const r = s.report;
    this.panel(260, 110, 1080, 700);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.dim;
    c.font = `700 24px ${FONT}`;
    c.fillText('ROUND OVER', 800, 175);
    c.fillStyle = COLORS.text;
    c.font = `900 110px ${FONT}`;
    c.fillText(r.score.toLocaleString('en-US'), 800, 290);
    c.fillStyle = COLORS.gold;
    c.font = `900 40px ${FONT}`;
    c.fillText(r.title, 800, 345);
    const tiles: [string, string][] = [
      ['CALL-TO-CLICK', r.medianReactionMs === null ? '—' : `${Math.round(r.medianReactionMs)} ms`],
      ['ACCURACY', `${Math.round(r.accuracy * 100)}%`],
      ['MAP RECALL', `${Math.round(r.recall * 100)}%`],
      ['BEST STREAK', `${r.bestStreak}`],
    ];
    tiles.forEach(([k, v], i) => {
      const x = 330 + i * 245;
      roundRect(c, x, 385, 225, 130, 14);
      c.fillStyle = '#0f2a4c';
      c.fill();
      c.fillStyle = COLORS.dim;
      c.font = `700 18px ${FONT}`;
      c.fillText(k, x + 112, 425);
      c.fillStyle = COLORS.text;
      c.font = `900 44px ${FONT}`;
      c.fillText(v, x + 112, 485);
    });
    c.fillStyle = COLORS.label;
    c.font = `700 30px ${FONT}`;
    const beat = Math.round(s.percentile * 100);
    c.fillText(`#${s.rank} today · better than ${beat}% of today's runs`, 800, 580);
    c.fillStyle = COLORS.dim;
    c.font = `600 22px ${FONT}`;
    c.fillText(`${r.hits} hits · ${r.misses} missed · ${r.friendlyFire} friendly fire · ${r.staleHits} stale info · ${r.cleared}/${r.calls} calls cleared`, 800, 625);
    const canAct = now - s.since >= 1200;
    c.globalAlpha = canAct ? 1 : 0.3;
    c.fillStyle = COLORS.gold;
    c.font = `900 38px ${FONT}`;
    c.fillText(s.qualifies ? 'CLICK TO ENTER YOUR INITIALS' : 'CLICK TO FINISH', 800, 705);
    c.globalAlpha = 1;
    const left = 1 - (now - s.since) / RULES.resultsMs;
    c.fillStyle = COLORS.roofEdge;
    c.fillRect(300, 770, 1000 * Math.max(0, left), 6);
  }

  private initials(s: Extract<BoothScreen, { kind: 'initials' }>, now: number) {
    const c = this.ctx;
    this.panel(360, 130, 880, 660);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillStyle = COLORS.gold;
    c.font = `900 48px ${FONT}`;
    c.fillText("YOU'RE ON TODAY'S BOARD", 800, 210);
    c.fillStyle = COLORS.dim;
    c.font = `600 24px ${FONT}`;
    c.fillText(`${s.report.score.toLocaleString('en-US')} pts · click ▲ ▼ to pick a letter, then OK`, 800, 255);
    for (let i = 0; i < 3; i++) {
      const x = 560 + i * 240;
      const active = i === s.slot;
      const btn = (_id: string, y: number, label: string) => {
        roundRect(c, x - 60, y, 120, 64, 12);
        c.fillStyle = active ? '#1d4a80' : '#0f2a4c';
        c.fill();
        c.fillStyle = active ? COLORS.text : COLORS.dim;
        c.font = `900 36px ${FONT}`;
        c.textBaseline = 'middle';
        c.fillText(label, x, y + 34);
        c.textBaseline = 'alphabetic';
      };
      btn('up', 300, '▲');
      roundRect(c, x - 80, 385, 160, 170, 16);
      c.fillStyle = active ? '#13355f' : '#0b1f3a';
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = active ? COLORS.gold : COLORS.roofEdge;
      c.stroke();
      c.fillStyle = i <= s.slot ? COLORS.text : COLORS.dim;
      c.font = `900 120px ${FONT}`;
      c.textBaseline = 'middle';
      c.fillText(i <= s.slot ? INITIAL_ALPHABET[s.letters[i]] : '-', x, 475);
      c.textBaseline = 'alphabetic';
      btn('down', 575, '▼');
    }
    roundRect(c, 680, 675, 240, 80, 16);
    c.fillStyle = COLORS.gold;
    c.fill();
    c.fillStyle = COLORS.bg0;
    c.font = `900 40px ${FONT}`;
    c.textBaseline = 'middle';
    c.fillText(s.slot < 2 ? 'OK ▶' : 'SAVE', 800, 717);
    c.textBaseline = 'alphabetic';
    const left = 1 - (now - s.since) / RULES.initialsMs;
    c.fillStyle = COLORS.roofEdge;
    c.fillRect(400, 772, 800 * Math.max(0, left), 6);
  }
}

export function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
