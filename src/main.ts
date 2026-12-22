import './style.css';
import { Booth } from './engine/booth';
import { Leaderboard, dayKey, INITIAL_ALPHABET } from './engine/leaderboard';
import { Run } from './engine/run';
import { RULES } from './engine/rules';
import { WORLD, type Point } from './engine/map';
import { createBot, SKILLS, type BotDriver } from './engine/bot';
import { Renderer, initialsButtons } from './ui/render';
import { Sfx } from './ui/audio';
import { openChannel } from './ui/sync';
import { loadSettings, saveSettings, type Settings } from './ui/settings';

const params = new URLSearchParams(location.search);
/** Test-only clock speed-up (used by the booth soak test). Ignored unless ?test=1. */
const TEST = params.get('test') === '1';
const SPEED = TEST ? Math.max(1, Number(params.get('speed') ?? '1')) : 1;
/** Test-only self-play (README screenshots and the demo footage). ?test=1&autoplay=regular */
const AUTOPLAY = TEST ? (params.get('autoplay') as keyof typeof SKILLS | null) : null;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
const renderer = new Renderer(ctx);
renderer.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sfx = new Sfx();
const channel = openChannel();
let settings: Settings = loadSettings();
renderer.highContrast = settings.highContrast;
sfx.enabled = settings.sound && !TEST;

const board = new Leaderboard(localStorage);
const wall0 = Date.now();
const perf0 = performance.now();
const clock = () => wall0 + (performance.now() - perf0) * SPEED;

const booth = new Booth(board, { dailySeed: settings.dailySeed, eventName: settings.eventName, topN: settings.topN }, clock());

// Attract mode plays itself in the background so the booth screen is always moving.
let attractRun: Run | null = null;
let attractBot: BotDriver | null = null;
let attractCount = 0;

// ---- layout: fit 1600x900 into the window, letterboxed, crisp on HiDPI ----
let scale = 1, offX = 0, offY = 0;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  scale = Math.min(innerWidth / WORLD.width, innerHeight / WORLD.height);
  offX = (innerWidth - WORLD.width * scale) / 2;
  offY = (innerHeight - WORLD.height * scale) / 2;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
}
addEventListener('resize', resize);
resize();

function toWorld(e: { clientX: number; clientY: number }): Point {
  return { x: (e.clientX - offX) / scale, y: (e.clientY - offY) / scale };
}

// ---- input: one primary action. Pointer covers mouse, touch and pen. ----
function primary(at: Point | undefined) {
  const now = clock();
  const s = booth.screen;
  if (s.kind === 'initials' && at) {
    const b = initialsButtons(s.slot).find((btn) => at.x >= btn.x && at.x <= btn.x + btn.w && at.y >= btn.y && at.y <= btn.y + btn.h);
    if (b?.id === 'up') booth.letter(-1, now);
    else if (b?.id === 'down') booth.letter(1, now);
    else if (b?.id === 'ok') booth.confirmLetter(now);
    if (b) sfx.click();
    return;
  }
  booth.press(now, at);
}
let cursor: Point | null = null;
canvas.addEventListener('pointermove', (e) => (cursor = toWorld(e)));
canvas.addEventListener('pointerleave', () => (cursor = null));
canvas.addEventListener('pointerdown', (e) => {
  if (panel.open) return;
  e.preventDefault();
  cursor = toWorld(e);
  primary(cursor);
});
addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    panel.toggle();
    return;
  }
  if (panel.open) return;
  const s = booth.screen;
  if (s.kind === 'initials') {
    const now = clock();
    if (e.key === 'ArrowUp') booth.letter(-1, now);
    else if (e.key === 'ArrowDown') booth.letter(1, now);
    else if (e.key === 'Enter' || e.key === ' ') booth.confirmLetter(now);
    else if (/^[a-z0-9]$/i.test(e.key)) {
      const idx = '0123456789'.includes(e.key) ? 26 + Number(e.key) : e.key.toUpperCase().charCodeAt(0) - 65;
      s.letters[s.slot] = idx;
      booth.confirmLetter(now);
    }
    return;
  }
  if ((e.key === ' ' || e.key === 'Enter') && s.kind !== 'playing') primary(undefined);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---- operator panel (Ctrl+Shift+O): staff only, never needed by players ----
const panel = (() => {
  const el = document.getElementById('operator') as HTMLDivElement;
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const fill = () => {
    $<HTMLInputElement>('op-event').value = settings.eventName;
    $<HTMLInputElement>('op-daily').checked = settings.dailySeed;
    $<HTMLInputElement>('op-sound').checked = settings.sound;
    $<HTMLInputElement>('op-voice').checked = settings.voice;
    $<HTMLInputElement>('op-top').value = String(settings.topN);
    $<HTMLInputElement>('op-contrast').checked = settings.highContrast;
    $('op-stats').textContent = `${board.top(100000, dayKey(clock())).length} runs today · ${board.all().length} stored · ${booth.sessions} sessions since launch`;
  };
  const apply = () => {
    settings = {
      eventName: $<HTMLInputElement>('op-event').value.trim().slice(0, 32) || "Sky's The Limit",
      dailySeed: $<HTMLInputElement>('op-daily').checked,
      sound: $<HTMLInputElement>('op-sound').checked,
      voice: $<HTMLInputElement>('op-voice').checked,
      topN: Math.max(3, Math.min(25, Number($<HTMLInputElement>('op-top').value) || 10)),
      highContrast: $<HTMLInputElement>('op-contrast').checked,
    };
    saveSettings(settings);
    sfx.enabled = settings.sound;
    renderer.highContrast = settings.highContrast;
    booth.options = { dailySeed: settings.dailySeed, eventName: settings.eventName, topN: settings.topN };
    fill();
  };
  el.addEventListener('change', apply);
  $('op-board').addEventListener('click', () => window.open('./board.html', 'callout-board', 'popup'));
  $('op-full').addEventListener('click', () => void document.documentElement.requestFullscreen?.());
  $('op-reset').addEventListener('click', () => {
    booth.reset(clock());
    renderer.resetEffects();
  });
  $('op-csv').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([board.toCsv()], { type: 'text/csv' }));
    a.download = `callout-scores-${dayKey(clock())}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('op-clear').addEventListener('click', () => {
    if (confirm("Clear TODAY's leaderboard? This cannot be undone.")) {
      board.clearDay(dayKey(clock()));
      channel.post({ type: 'cleared' });
      fill();
    }
  });
  $('op-close').addEventListener('click', () => api.toggle());
  const api = {
    open: false,
    toggle() {
      api.open = !api.open;
      el.hidden = !api.open;
      if (api.open) fill();
    },
  };
  return api;
})();

// ---- test-only autoplay: a simulated player with a visible, smoothly moving crosshair ----
const DEMO_INITIALS = ['ACE', 'NOV', 'JET', 'SKY', 'ZAP', 'KIT', 'RAY', 'LUX', 'MIA'];
let autoBot: { runSeed: number; startAt: number; bot: BotDriver } | null = null;
function autoplay(now: number) {
  if (!AUTOPLAY) return;
  const s = booth.screen;
  if (s.kind === 'attract' && now - s.since > 2500) primary({ x: 800, y: 450 });
  if (s.kind === 'playing') {
    const run = s.run;
    if (!autoBot || autoBot.startAt !== run.startAt) {
      autoBot = { runSeed: run.seed, startAt: run.startAt, bot: createBot(SKILLS[AUTOPLAY] ?? SKILLS.regular, run.seed) };
      const click = run.click.bind(run);
      run.click = (p: Point, n: number) => {
        cursor = { ...p };
        click(p, n);
      };
    }
    const aim = run.liveTargets().find((t) => t.kind === 'enemy' && run.call?.zones.includes(t.zone));
    if (aim) {
      cursor ??= { x: 800, y: 500 };
      cursor = { x: cursor.x + (aim.x - cursor.x) * 0.2, y: cursor.y + (aim.y - cursor.y) * 0.2 };
    }
    autoBot.bot.tick(run, now);
  }
  if (s.kind === 'results' && now - s.since > 4500) primary({ x: 800, y: 450 });
  if (s.kind === 'initials' && now - s.since > 450) {
    const want = DEMO_INITIALS[s.seed % DEMO_INITIALS.length];
    s.letters[s.slot] = INITIAL_ALPHABET.indexOf(want[s.slot]);
    booth.confirmLetter(now);
  }
}

// ---- main loop ----
let lastScreen = '';
let lastBeep = -1;
let lastLivePost = 0;

function tick() {
  const now = clock();
  booth.update(now);
  autoplay(now);
  const s = booth.screen;
  canvas.classList.toggle('playing', s.kind === 'playing');

  if (s.kind !== lastScreen) {
    lastScreen = s.kind;
    renderer.resetEffects();
    channel.post({ type: 'screen', screen: s.kind });
    if (s.kind === 'results') sfx.fanfare();
    if (s.kind === 'attract') attractRun = null;
    lastBeep = -1;
  }

  for (const e of booth.takeEvents()) {
    if (e.type === 'saved') channel.post({ type: 'saved', entry: e.entry, rank: board.rankFor(e.entry.score, e.entry.day) - 1 });
  }

  if (s.kind === 'countdown') {
    const n = Math.ceil((RULES.countdownMs - (now - s.since)) / 1000);
    if (n !== lastBeep) {
      lastBeep = n;
      sfx.beep(n <= 0);
    }
  }

  if (s.kind === 'playing') {
    const events = s.run.takeEvents();
    renderer.onRunEvents(events, now);
    for (const e of events) {
      if (e.type === 'call') {
        sfx.call();
        sfx.say(e.call.text, settings.voice);
      } else if (e.type === 'rotate') {
        sfx.rotate();
        sfx.say(e.call.text, settings.voice);
      } else if (e.type === 'hit') sfx.hit(e.streak);
      else if (e.type === 'friendly') sfx.friendly();
      else if (e.type === 'stale') sfx.stale();
      else if (e.type === 'whiff') sfx.whiff();
      else if (e.type === 'phase' && e.phase.id !== 'warmup') sfx.phase();
    }
    if (now - lastLivePost > 250) {
      lastLivePost = now;
      channel.post({
        type: 'live',
        score: s.run.stats.score,
        phase: s.run.phase.label,
        remainingMs: s.run.remainingMs(now),
        streak: s.run.stats.streak,
        paceRank: board.rankFor(Math.round((s.run.stats.score * RULES.runMs) / Math.max(5000, s.run.elapsed(now))), dayKey(now)),
        call: s.run.call?.text ?? null,
      });
    }
  }

  if (s.kind === 'attract') {
    if (!attractRun || attractRun.finished) {
      attractRun = new Run(1000 + attractCount++, now);
      attractBot = createBot(SKILLS.regular, attractCount);
    }
    attractRun.update(now);
    attractBot!.tick(attractRun, now);
    attractRun.takeEvents();
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#050d1a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  const day = dayKey(now);
  renderer.frame(s, now, { attractRun, top: board.top(3, day), eventName: settings.eventName, todayCount: board.top(100000, day).length, cursor });
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// Offline after first load (booth Wi-Fi is unreliable).
if ('serviceWorker' in navigator && import.meta.env.PROD && !TEST) {
  void navigator.serviceWorker.register('./sw.js');
}

// Test hook for the end-to-end and soak tests only.
if (TEST) {
  (window as unknown as Record<string, unknown>).__callout = {
    booth,
    board,
    renderer,
    clock,
    worldToClient: (p: Point) => ({ x: offX + p.x * scale, y: offY + p.y * scale }),
  };
}
