import { test, expect, type Page } from '@playwright/test';

type Hook = {
  booth: { screen: { kind: string; run?: { liveTargets(): { kind: string; x: number; y: number }[] } } };
  board: { all(): { initials: string; score: number }[] };
  worldToClient(p: { x: number; y: number }): { x: number; y: number };
};

async function screen(page: Page) {
  return page.evaluate(() => (window as unknown as { __callout: Hook }).__callout.booth.screen.kind);
}

/** Click real enemies with the real mouse until the run ends. */
async function playRound(page: Page) {
  const deadline = Date.now() + 120_000; // a 75 s run at speed 3 takes ~25 s
  for (;;) {
    const kind = await screen(page);
    if (kind === 'results') return;
    if (kind !== 'playing' || Date.now() > deadline) throw new Error(`round did not reach results (screen: ${kind})`);
    const pts = await page.evaluate(() => {
      const h = (window as unknown as { __callout: Hook }).__callout;
      const run = h.booth.screen.run;
      return run ? run.liveTargets().filter((t) => t.kind === 'enemy').map((t) => h.worldToClient(t)) : [];
    });
    if (pts[0]) await page.mouse.click(pts[0].x, pts[0].y);
    else await page.waitForTimeout(30);
  }
}

test('full booth loop with the live leaderboard on a second screen', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/index.html?test=1&speed=3');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const boardPage = await context.newPage();
  await boardPage.goto('/board.html');
  await expect(boardPage.locator('#top')).toContainText('No runs yet today');
  // Background tabs get no animation frames in headless Chromium, so put the game in front.
  await page.bringToFront();

  expect(await screen(page)).toBe('attract');
  await page.mouse.click(800, 450);
  expect(await screen(page)).toBe('countdown');
  await expect.poll(() => screen(page), { timeout: 10_000 }).toBe('playing');
  await playRound(page);

  // Results show real numbers; wait past the stray-click guard, then enter initials with the mouse.
  await page.waitForTimeout(1000);
  await page.mouse.click(800, 450);
  await expect.poll(() => screen(page)).toBe('initials');
  const ok = await page.evaluate(() => (window as unknown as { __callout: Hook }).__callout.worldToClient({ x: 800, y: 715 }));
  const down = await page.evaluate(() => (window as unknown as { __callout: Hook }).__callout.worldToClient({ x: 560, y: 605 }));
  await page.mouse.click(down.x, down.y); // A -> B
  await page.mouse.click(ok.x, ok.y);
  await page.mouse.click(ok.x, ok.y);
  await page.mouse.click(ok.x, ok.y);
  await expect.poll(() => screen(page)).toBe('attract');

  const saved = await page.evaluate(() => (window as unknown as { __callout: Hook }).__callout.board.all());
  expect(saved).toHaveLength(1);
  expect(saved[0].initials).toBe('BAA');
  expect(saved[0].score).toBeGreaterThan(0);
  // The second screen updated live, without a reload and without a network.
  await expect(boardPage.locator('#top li').first()).toContainText('BAA');
  await page.screenshot({ path: 'test-results/attract-after.png' });
  expect(errors).toEqual([]);
});

test('an unattended run aborts and resets to attract', async ({ page }) => {
  await page.goto('/index.html?test=1&speed=10');
  await page.evaluate(() => localStorage.clear());
  await page.mouse.click(800, 450);
  await expect.poll(() => screen(page), { timeout: 10_000 }).toBe('playing');
  await expect.poll(() => screen(page), { timeout: 15_000 }).toBe('attract');
  const saved = await page.evaluate(() => (window as unknown as { __callout: Hook }).__callout.board.all());
  expect(saved).toHaveLength(0);
});

test('leaderboard survives a reload and a corrupt store', async ({ page }) => {
  await page.goto('/index.html?test=1');
  await page.evaluate(() => localStorage.setItem('callout.v1.scores', '{broken'));
  await page.reload();
  expect(await screen(page)).toBe('attract');
  await page.goto('/board.html');
  await expect(page.locator('#top')).toContainText('No runs yet today');
});
