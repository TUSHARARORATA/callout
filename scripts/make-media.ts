/**
 * Makes the README screenshots and GIF from the real game, played by the built-in simulated player.
 * Run:  npm run build && npm run preview   (in one terminal)
 *       node scripts/make-media.ts          (in another)
 * Output: docs/img/*.png and docs/img/gameplay.gif (needs ffmpeg for the GIF).
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const OUT = 'docs/img';
mkdirSync(OUT, { recursive: true });

const kind = (p: Page) => p.evaluate(() => (window as any).__callout.booth.screen.kind as string);
const elapsed = (p: Page) =>
  p.evaluate(() => {
    const h = (window as any).__callout;
    const s = h.booth.screen;
    return s.kind === 'playing' ? h.clock() - s.run.startAt : -1;
  });
async function until(p: Page, test: () => Promise<boolean>, ms = 180_000) {
  const t0 = Date.now();
  while (!(await test())) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await p.waitForTimeout(40);
  }
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });

// 1) Fill today's board with real simulated runs (fast clock), mixed skill levels.
const seedPage = await ctx.newPage();
await seedPage.goto(`${BASE}/index.html?test=1`);
await seedPage.evaluate(() => localStorage.clear());
for (const skill of ['pro', 'regular', 'casual', 'regular', 'pro', 'casual', 'regular']) {
  await seedPage.goto(`${BASE}/index.html?test=1&speed=12&autoplay=${skill}`);
  await until(seedPage, async () => (await kind(seedPage)) === 'playing');
  await until(seedPage, async () => (await kind(seedPage)) === 'attract');
}
await seedPage.close();

// 2) One real-time run for screenshots and the GIF.
const page = await ctx.newPage();
await page.goto(`${BASE}/index.html?test=1&autoplay=regular`);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/attract.png` });
await until(page, async () => (await kind(page)) === 'countdown');
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/countdown.png` });
await until(page, async () => (await elapsed(page)) > 6000);

// GIF frames: 6 s of warm-up play at 12 fps.
const frames = '/tmp/callout-gif-frames';
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
for (let i = 0; i < 72; i++) {
  await page.screenshot({ path: `${frames}/f${String(i).padStart(3, '0')}.png` });
  await page.waitForTimeout(40);
}
await until(page, async () =>
  page.evaluate(() => {
    const r = (window as any).__callout.booth.screen.run;
    return !!r && r.liveTargets().length >= 2 && r.phase.id === 'warmup';
  }),
);
await page.screenshot({ path: `${OUT}/warmup.png` });
await until(page, async () => (await elapsed(page)) > 24_000);
await until(page, async () => page.evaluate(() => ((window as any).__callout.booth.screen.run?.liveTargets().length ?? 0) >= 3));
await page.screenshot({ path: `${OUT}/mid-round.png` });
await until(page, async () =>
  page.evaluate(() => {
    const c = (window as any).__callout.booth.screen.run?.call;
    return !!c && !!c.rotate?.done && c.targets.some((t: any) => t.alive && t.kind === 'stale');
  }),
);
await page.waitForTimeout(60);
await page.screenshot({ path: `${OUT}/clutch-rotate.png` });
await until(page, async () => (await kind(page)) === 'results');
await page.waitForTimeout(1300);
await page.screenshot({ path: `${OUT}/results.png` });
await until(page, async () => (await kind(page)) === 'initials' || (await kind(page)) === 'attract');
if ((await kind(page)) === 'initials') {
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/initials.png` });
}

// 3) The second-screen leaderboard, with the run in progress on the game screen.
const boardPage = await ctx.newPage();
await boardPage.setViewportSize({ width: 1600, height: 900 });
await boardPage.goto(`${BASE}/board.html`);
await until(page, async () => (await kind(page)) === 'playing');
await page.waitForTimeout(9000);
await boardPage.screenshot({ path: `${OUT}/leaderboard.png` });

await browser.close();

if (existsSync('/opt/homebrew/bin/ffmpeg') || process.env.FFMPEG) {
  const ff = process.env.FFMPEG ?? '/opt/homebrew/bin/ffmpeg';
  execFileSync(ff, ['-y', '-loglevel', 'error', '-framerate', '12', '-i', `${frames}/f%03d.png`, '-vf',
    'scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
    `${OUT}/gameplay.gif`]);
}
console.log('media written to', OUT);
