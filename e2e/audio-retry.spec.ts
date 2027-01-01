// A reading that failed to load is asked for again when its story is opened next, or while it
// is open, when the network returns.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';

const { stories } = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8')));
const story = stories.find((each) => each.audio !== null);
if (!story?.audio) throw new Error('the demo has no story with audio');
const { route, audio } = story;

// Without the worker every reading goes to the network, where the route below sees it.
test.use({ serviceWorkers: 'block' });

const noReading = (page: Page) => page.locator('[data-story-no-reading]');
const listen = (page: Page) => page.locator('[data-story-actions] [data-story-play]');

/** Opens the story while its reading cannot be had; the answer brings the network back. */
async function openWithoutReading(page: Page): Promise<() => void> {
  let down = true;
  await page.route(`**/audio/${audio}.m4a`, (each) => (down ? each.abort() : each.continue()));
  await page.goto('/stories/all/');
  await page.locator(`.story-card[href$="/${route}/"]`).click();
  await expect(noReading(page)).toBeVisible();
  await expect(listen(page)).toBeHidden();
  return () => { down = false; };
}

async function playsFrom(page: Page, least: number): Promise<void> {
  await expect(noReading(page)).toBeHidden();
  await page.locator('audio').evaluate((element: HTMLAudioElement) => { element.muted = true; });
  await listen(page).click();
  await expect.poll(() => page.locator('audio').evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(least);
}

test('a reading that failed once comes on the next opening', async ({ page }) => {
  const up = await openWithoutReading(page);
  await page.locator('.story-bar [data-story-close]').click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'library');
  up();
  await page.locator(`.story-card[href$="/${route}/"]`).click();
  await playsFrom(page, 0);
});

test('a reading that failed comes to the open story when the network returns, from where it was left', async ({ page, context }) => {
  await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); },
    [`unejanku:v1:pos:${route}`, JSON.stringify({ t: 30, d: story.duration, at: Date.now() })] as const);
  const up = await openWithoutReading(page);
  await context.setOffline(true);
  up();
  await context.setOffline(false);
  await playsFrom(page, 29);
});

test('a reading cut off while it played goes on from there when the network returns', async ({ page, context }) => {
  await page.goto(`/stories/${route}/`);
  await page.locator('audio').evaluate((element: HTMLAudioElement) => { element.muted = true; });
  await listen(page).click();
  await expect.poll(() => page.locator('audio').evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
  // What the browser says when the connection ends under a reading.
  await page.locator('audio').evaluate((element: HTMLAudioElement) => {
    element.pause();
    element.currentTime = 40;
    element.dispatchEvent(new Event('error'));
  });
  await expect(noReading(page)).toBeVisible();
  await context.setOffline(true);
  await context.setOffline(false);
  await playsFrom(page, 39);
});

test('a reading that failed when the story before it ended starts from where it was once left', async ({ page }) => {
  const before = stories[stories.findIndex((each) => each.route === route) + 1];
  if (!before?.audio) throw new Error('the demo needs two stories with audio');
  await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); },
    [`unejanku:v1:pos:${route}`, JSON.stringify({ t: 30, d: story.duration, at: Date.now() })] as const);
  let down = true;
  await page.route(`**/audio/${audio}.m4a`, (each) => (down ? each.abort() : each.continue()));
  await page.goto(`/stories/${before.route}/`);
  await page.evaluate(() => { window.localStorage.setItem('unejanku:v1:sleep', JSON.stringify({ count: 2, dim: false })); });
  await page.reload();
  await page.locator('audio').evaluate((element: HTMLAudioElement) => { element.muted = true; });
  await listen(page).click();
  await expect.poll(() => page.locator('audio').evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
  await page.locator('audio').evaluate((element: HTMLAudioElement) => { element.currentTime = element.duration - 0.3; });
  await expect(page).toHaveURL(new RegExp(`/stories/${route}/`));
  await expect(noReading(page)).toBeVisible();
  down = false;
  await page.evaluate(() => { window.dispatchEvent(new Event('online')); });
  await playsFrom(page, 29);
});
