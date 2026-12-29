// Each place of the app has an address: a page file of its own, whose links and history hold.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { muted } from './audio.ts';
import { FAMILY_URL } from './build.ts';
import { openControlled } from './save.ts';

const [first, second] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!first?.audio || !second?.audio) throw new Error('the demo needs two stories with audio first');

const body = (page: Page) => page.locator('body');
const STORY = `/stories/${first.route}/`;

test('a story\'s link says whose story it is before any script runs', async ({ request }) => {
  const html = await (await request.get(STORY)).text();
  expect(html).toContain(`<title>${first.title} - Unejänku</title>`);
  expect(html).toContain(`<link rel="canonical" href="https://khe.ee${STORY}">`);
  expect(html).toContain(`<meta property="og:title" content="${first.title}">`);
  const picture = /<meta property="og:image" content="https:\/\/khe\.ee([^"]+)">/.exec(html)?.[1] ?? '';
  expect(picture).toMatch(/^\/stories\/assets\/share-siil-otsis-und-[0-9a-f]{10}\.jpg$/);
  expect((await request.get(picture)).headers()['content-type']).toBe('image/jpeg');
  // Without a picture of its own the app's.
  expect(await (await request.get(`/stories/${second.route}/`)).text()).toContain('<meta property="og:image" content="https://khe.ee/share/stories.jpg">');
});

test('a wrong address is not found on khe.ee, and one without its slash finds it', async ({ request }) => {
  expect((await request.get('/stories/pole-olemas/')).status()).toBe(404);
  expect((await request.get(`/stories/${first.route}`)).url()).toMatch(new RegExp(`${STORY}$`));
  expect((await request.get('/stories/new/')).status()).toBe(404);
});

for (const [build, base] of [['public', '/stories/'], ['family', `${FAMILY_URL}/`]] as const) {
  test(`the ${build} build goes through its addresses and back`, async ({ page }) => {
    await page.goto(base);
    await page.evaluate(() => { document.body.dataset.sameLoad = ''; });
    await page.locator('.path-list').click();
    await expect(page).toHaveURL(/\/all\/(\?lang=et)?$/);
    await expect(page).toHaveTitle('Kõik jutud - Unejänku');
    await page.locator(`.story-card[href$="/${first.route}/"]`).click();
    await expect(page).toHaveURL(new RegExp(`/${first.route}/`));
    await expect(page).toHaveTitle(`${first.title} - Unejänku`);
    await page.locator('.story-bar [data-story-close]').click();
    await expect(body(page)).toHaveAttribute('data-view', 'library');
    await page.goForward();
    await expect(page.locator('#story-title')).toHaveText(first.title);
    await expect(body(page)).toHaveAttribute('data-view', 'story');
    await expect(body(page)).toHaveAttribute('data-same-load', '');
    await page.reload();
    await expect(body(page)).toHaveAttribute('data-view', 'story');
    await expect(page.locator('#story-title')).toHaveText(first.title);
    await page.locator('.story-bar [data-story-close]').click();
    await expect(body(page)).toHaveAttribute('data-view', 'library');
  });
}

test('a story opened by its link closes to the front', async ({ page }) => {
  await page.goto(STORY);
  await page.locator('.story-bar [data-story-close]').click();
  await expect(body(page)).toHaveAttribute('data-view', 'path');
  await expect(page).toHaveURL(/\/stories\/(\?lang=et)?$/);
  await expect(page).toHaveTitle('Unejänku');
});

test('the links from before open the same places', async ({ page }) => {
  for (const [old, now] of [[`#${first.route}`, `${first.route}/`], ['#koik-jutud', 'all/'], ['#kuidas-film', 'making-of/']] as const) {
    await page.goto('about:blank');
    await page.goto(`/stories/?lang=en${old}`);
    await expect(page).toHaveURL(new RegExp(`/stories/${now}\\?lang=en$`));
  }
  // One followed while the app is open, as from an old notification, can be gone back from.
  await page.evaluate((route) => { window.location.hash = route; }, second.route);
  await expect(page.locator('#story-title')).toHaveText(second.title);
  await expect(page).toHaveURL(new RegExp(`/stories/${second.route}/`));
  await page.goBack();
  await expect(body(page)).toHaveAttribute('data-view', 'making');
  await page.goto(`${FAMILY_URL}/#uus-jutt`);
  await expect(page).toHaveURL(/\/new\//);
  await expect(body(page)).toHaveAttribute('data-view', 'compose');
});

test('a link opens in a new tab too', async ({ page, context }) => {
  await page.goto('/stories/all/');
  const opened = context.waitForEvent('page');
  await page.locator(`.story-card[href$="/${second.route}/"]`).click({ modifiers: ['ControlOrMeta'] });
  const other = await opened;
  await expect(other.locator('#story-title')).toHaveText(second.title);
  await expect(other.locator('body')).toHaveAttribute('data-view', 'story');
  await expect(body(page)).toHaveAttribute('data-view', 'library');
});

test('a switch of the language keeps the story\'s name in the title', async ({ page }) => {
  await page.goto(STORY);
  await page.locator('.site-header [data-lang-option="en"]').click();
  await expect(page).toHaveTitle(`${first.title} - Sleepy Bunny`);
});

test('what a phone shares is the address shown, however the visitor came to it', async ({ page }) => {
  const canonical = page.locator('link[rel="canonical"]');
  await page.goto('/stories/all/');
  await expect(canonical).toHaveAttribute('href', 'https://khe.ee/stories/all/');
  await page.locator(`.story-card[href$="/${first.route}/"]`).click();
  await expect(canonical).toHaveAttribute('href', `https://khe.ee${STORY}`);
  await page.goBack();
  await expect(canonical).toHaveAttribute('href', 'https://khe.ee/stories/all/');
});

test('a story\'s page leaves the path\'s pictures until the path is shown', async ({ page }) => {
  await page.goto(STORY);
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()) !== undefined);
  await page.waitForTimeout(500);
  await expect(page.locator('.path-picture[src]')).toHaveCount(0);
  await page.locator('.story-bar [data-story-close]').click();
  await expect(page.locator('.path-picture:not([src])')).toHaveCount(0);
});

test('on a first visit to a story its sound comes before what others need', async ({ page }) => {
  await muted(page);
  const asked: string[] = [];
  page.on('request', (request) => { asked.push(new URL(request.url()).pathname); });
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/audio\//, async (route) => { await held; await route.continue().catch(() => {}); });
  await page.goto(STORY, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-story-play]').click();
  await page.waitForTimeout(3000);
  const others = () => asked.filter((path) => /\/path-/.test(path) || (/\/assets\/.+-[0-9a-f]{10}\.(json|svg|webp)$/.test(path) && !path.includes(first.route) && !path.includes(second.route)));
  expect(others()).toEqual([]);
  // The worker's install would fetch them all.
  const worker = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) !== undefined);
  expect(await worker()).toBe(false);
  release();
  await expect.poll(worker, { timeout: 10_000 }).toBe(true);
});

test('offline a story\'s own address opens it, and a wrong one is not made up', async ({ page, context }) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.goto(`/stories/${second.route}/`);
  await expect(page.locator('#story-title')).toHaveText(second.title);
  await expect(page.locator('[data-story-text] p').first()).toBeVisible();
  await expect(page.goto('/stories/pole-olemas/')).rejects.toThrow();
  await context.setOffline(false);
});

test('a story taken away is gone at its address, also under an old worker', async ({ page, context }) => {
  await openControlled(page);
  await context.route(`**${STORY}`, (route) => route.fulfill({ status: 404, body: 'gone' }));
  expect((await page.goto(STORY))?.status()).toBe(404);
  await context.unroute(`**${STORY}`);
  // A server in trouble is not an answer about the story.
  await context.route(`**${STORY}`, (route) => route.fulfill({ status: 502, body: '' }));
  await page.goto(STORY);
  await expect(page.locator('#story-title')).toHaveText(first.title);
});

test('four times larger, the sentence stands clear of the buttons', async ({ page }) => {
  await muted(page);
  await page.setViewportSize({ width: 320, height: 256 });
  await page.goto(STORY);
  await page.locator('[data-story-play]').click();
  await expect(body(page)).toHaveAttribute('data-listening', '');
  await page.evaluate(() => { const audio = document.querySelector('audio'); if (audio) audio.currentTime = 30; });
  await expect(page.locator('.story-line span')).not.toBeEmpty();
  const box = async (selector: string) => (await page.locator(selector).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const [bar, line, dock, play] = [await box('.story-bar .story-back'), await box('.story-line'), await box('.dock'), await box('.dock-play')];
  expect(line.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(line.height).toBeGreaterThan(100);
  expect(dock.y).toBeGreaterThanOrEqual(line.y + line.height);
  expect(play.y + play.height).toBeLessThanOrEqual(256);
  await expect(page.locator('.story .story-moon')).toBeHidden();
  await page.locator('.story-whole-button').click();
  const whole = await box('.dock-play');
  expect(whole.y + whole.height).toBeLessThanOrEqual(256);
});
