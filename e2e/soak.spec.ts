import { test, expect } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Booth soak test: many back-to-back sessions in one browser tab, at a sped-up clock,
 * with input sent as real pointer events. Records frame times and JS heap so the
 * "responsive during sustained use" claim is backed by data (docs/data/soak.json).
 */
const SESSIONS = Number(process.env.SOAK_SESSIONS ?? 40);
const SPEED = 15;

test(`soak: ${SESSIONS} sessions without a reload`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/index.html?test=1&speed=${SPEED}`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const result = await page.evaluate(async (sessions) => {
    type T = { kind: string; x: number; y: number };
    const h = (window as any).__callout;
    const canvas = document.getElementById('game')!;
    const frames: number[] = [];
    const screens: string[] = [];
    let last = performance.now();
    let done = 0;
    let prevKind = h.booth.screen.kind;
    const heap0 = (performance as any).memory?.usedJSHeapSize ?? null;
    const t0 = performance.now();
    const press = (x: number, y: number) => {
      const p = h.worldToClient({ x, y });
      canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: p.x, clientY: p.y, bubbles: true }));
    };
    await new Promise<void>((resolve) => {
      let i = 0;
      const loop = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        const s = h.booth.screen;
        if (s.kind !== prevKind) {
          screens.push(s.kind);
          if (prevKind !== 'attract' && s.kind === 'attract') done++;
          prevKind = s.kind;
        }
        if (done >= sessions) return resolve();
        i++;
        if (s.kind === 'attract' && i % 10 === 0) press(800, 450);
        if (s.kind === 'playing' && i % 2 === 0) {
          const live: T[] = s.run.liveTargets();
          // Mostly correct play, with some friendly fire and stale clicks to exercise every path.
          const pick = live.find((t) => (i % 17 === 0 ? t.kind !== 'enemy' : t.kind === 'enemy'));
          if (pick) press(pick.x, pick.y);
          else if (i % 40 === 0) press(20, 880);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const sorted = frames.slice(60).sort((a, b) => a - b);
    const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    return {
      sessions: done,
      wallSeconds: Math.round((performance.now() - t0) / 1000),
      frames: sorted.length,
      frameMs: { p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), max: +sorted[sorted.length - 1].toFixed(2) },
      heapMB: heap0 === null ? null : { start: +(heap0 / 1e6).toFixed(1), end: +((performance as any).memory.usedJSHeapSize / 1e6).toFixed(1) },
      savedScores: h.board.all().length,
      endScreen: h.booth.screen.kind,
      transitions: screens.length,
    };
  }, SESSIONS);

  const out = { ...result, clockSpeed: SPEED, ranAt: new Date().toISOString(), userAgent: await page.evaluate(() => navigator.userAgent), errors };
  mkdirSync('docs/data', { recursive: true });
  writeFileSync('docs/data/soak.json', JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out, null, 2));

  expect(errors).toEqual([]);
  expect(result.sessions).toBe(SESSIONS);
  expect(result.endScreen).toBe('attract');
  expect(result.frameMs.p95).toBeLessThan(34); // ~30 fps floor at the 95th percentile
});
