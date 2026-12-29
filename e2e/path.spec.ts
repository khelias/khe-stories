import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { positionKey } from '../src/resume.ts';
import { SLEEP_KEY } from '../src/sleep.ts';
import { FAMILY_URL } from './build.ts';

// The demo in the order it was told: two stories with a reading, one without, and a child's.
const catalog = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8')));
const [first, second, , newest] = catalog.stories;
if (!first?.audio || !second?.audio || !newest) throw new Error('the demo needs two stories with audio first, and four in all');
const KNOWN = 'unejanku:v1:known';

async function muted(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { const audio = document.querySelector('audio'); if (audio) audio.muted = true; });
  });
}

/** What this phone has known before: every story but these. */
async function knowsAllBut(page: Page, ...routes: string[]): Promise<void> {
  const known = catalog.stories.map(({ route }) => route).filter((route) => !routes.includes(route));
  await page.addInitScript(({ key, value }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, { key: KNOWN, value: JSON.stringify(known) });
}

/** Goes to the last second of the story that plays. */
async function toItsEnd(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const audio = document.querySelector('audio');
    if (!audio) throw new Error('no audio');
    if (!Number.isFinite(audio.duration)) await new Promise((resolve) => audio.addEventListener('loadedmetadata', resolve, { once: true }));
    audio.currentTime = audio.duration - 1;
  });
}

const title = (page: Page) => page.locator('.path-title');
const view = (page: Page) => page.locator('body');

test('the app opens on the path at the newest story, and arrow keys walk it', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/`);
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(title(page)).toHaveText(newest.title);
  await expect(page.locator('.path-frame:visible img').first()).toHaveAttribute('src', /assets\//);
  await page.locator('.path-walk').press('Home');
  await expect(title(page)).toHaveText(first.title);
  await page.locator('.path-walk').press('ArrowRight');
  await expect(title(page)).toHaveText(second.title);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('it opens at the story left unfinished', async ({ page }) => {
  await page.addInitScript(({ key }) => { localStorage.setItem(key, JSON.stringify({ t: 12, d: 36.699, at: Date.now() })); }, { key: positionKey(second.route) });
  await page.goto(`${FAMILY_URL}/`);
  await expect(title(page)).toHaveText(second.title);
  await expect(page.locator('.path-action')).toContainText('Kuula edasi');
});

// WebKit runs the module before the stylesheets; a link a script adds does the same in Chromium.
test('it opens at the newest story also when the styles come after the script', async ({ page }) => {
  await page.route(`${FAMILY_URL}/`, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const late = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href: string) => `<script>document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '${href}' }))</script>`);
    expect(late).not.toBe(html);
    await route.fulfill({ response, body: late });
  });
  await page.route('**/*.css', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.goto(`${FAMILY_URL}/`);
  await expect(title(page)).toHaveText(newest.title);
  await expect.poll(() => page.locator('.path-walk').evaluate((walk) => walk.scrollLeft)).toBeGreaterThan(100);
});

test('the button plays the story in the tap, and closing goes back to its place', async ({ page }) => {
  await muted(page);
  await page.goto(`${FAMILY_URL}/`);
  await page.locator('.path-walk').press('Home');
  await expect(title(page)).toHaveText(first.title);
  await page.locator('.path-action').click();
  await expect(view(page)).toHaveAttribute('data-view', 'story');
  await expect(view(page)).toHaveAttribute('data-playing', '');
  await expect(view(page)).toHaveAttribute('data-listening', '');
  await page.locator('.story-bar [data-story-close]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(title(page)).toHaveText(first.title);
  await expect(page.locator('[data-mini]')).toBeVisible();
});

test('the list has its own address, and closing a story goes back to where it was opened', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/`);
  await page.locator('.path-list').click();
  await expect(view(page)).toHaveAttribute('data-view', 'library');
  await expect(page).toHaveURL(/#koik-jutud$/);
  await page.locator(`.cards .story-card[href="#${second.route}"]`).click();
  await expect(view(page)).toHaveAttribute('data-view', 'story');
  await page.locator('.story-bar [data-story-close]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'library');
  await page.locator('.compose-link').click();
  await expect(view(page)).toHaveAttribute('data-view', 'compose');
  await page.locator('.compose [data-story-close]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'library');
  await page.locator('.library .library-back').click();
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(title(page)).toHaveText(second.title);
});

test('a story opened by its own address closes to the path, at its place', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/#${first.route}`);
  await expect(view(page)).toHaveAttribute('data-view', 'story');
  await page.locator('.story-bar [data-story-close]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(title(page)).toHaveText(first.title);
});

test('a story new to this phone waits behind the curtain until it is opened', async ({ page }) => {
  await muted(page);
  await knowsAllBut(page, second.route);
  await page.goto(`${FAMILY_URL}/`);
  await expect(title(page)).toHaveText('Uus jutt');
  await page.locator('.path-action').click();
  await expect(page.locator('.path-curtain')).toHaveClass(/is-open/);
  await expect(title(page)).toHaveText(second.title);
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await page.reload();
  await expect(title(page)).toHaveText('Uus jutt');
  await page.locator('.path-action').click();
  await expect(title(page)).toHaveText(second.title);
  await page.locator('.path-action').click();
  await expect(view(page)).toHaveAttribute('data-playing', '');
  await page.goto(`${FAMILY_URL}/?again`);
  await expect(page.locator('.path-curtain')).toHaveCount(0);
});

for (const [when, hours, opens] of [['days ago', 72, 'Uus jutt'], ['an hour ago', 1, first.title]] as const) {
  test(`with a new story waiting, one left unfinished ${when} opens at "${opens}"`, async ({ page }) => {
    await knowsAllBut(page, second.route);
    const left = JSON.stringify({ t: 12, d: first.duration, at: Date.now() - hours * 3_600_000 });
    await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: positionKey(first.route), value: left });
    await page.goto(`${FAMILY_URL}/`);
    await expect(title(page)).toHaveText(opens);
  });
}

test('a new story played by the sleep counter is new no longer, and closes to its place', async ({ page }) => {
  await muted(page);
  await knowsAllBut(page, second.route);
  await page.addInitScript((key) => { localStorage.setItem(key, JSON.stringify({ count: 2, dim: false })); }, SLEEP_KEY);
  await page.goto(`${FAMILY_URL}/#${first.route}`);
  await page.locator('[data-story-play]').click();
  await expect(view(page)).toHaveAttribute('data-playing', '');
  await toItsEnd(page);
  await expect(page).toHaveURL(new RegExp(`#${second.route}$`), { timeout: 10_000 });
  await page.locator('.story-bar [data-story-close]').click();
  await expect(title(page)).toHaveText(second.title);
  await expect(page.locator('.path-curtain')).toHaveClass(/is-open/);
});

test('of two new stories the newest reading waits, and the sleep counter goes on from its place at the end', async ({ page }) => {
  await muted(page);
  await knowsAllBut(page, first.route, second.route);
  await page.addInitScript((key) => { localStorage.setItem(key, JSON.stringify({ count: 2, dim: false })); }, SLEEP_KEY);
  await page.goto(`${FAMILY_URL}/`);
  await expect(title(page)).toHaveText('Uus jutt');
  await page.locator('.path-walk').press('Home');
  await expect(title(page)).toHaveText(first.title);
  await page.goto(`${FAMILY_URL}/#${second.route}`);
  await page.locator('[data-story-play]').click();
  await expect(view(page)).toHaveAttribute('data-playing', '');
  await toItsEnd(page);
  await expect(page).toHaveURL(new RegExp(`#${first.route}$`), { timeout: 10_000 });
});

test('a browser that stores nothing opens on the path without a curtain', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } }); });
  await page.goto(`${FAMILY_URL}/`);
  await expect(title(page)).toHaveText(newest.title);
  await expect(page.locator('.path-curtain')).toHaveCount(0);
});

test('the empty stage at the end leads to making up a story, and the first visit has no curtain', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('.path-curtain')).toHaveCount(0);
  await page.locator('.path-walk').press('End');
  await expect(page.locator('.path-action')).toHaveText('Mõtle välja uus jutt');
  await page.locator('.path-action').click();
  await expect(view(page)).toHaveAttribute('data-view', 'compose');
  await page.locator('.compose [data-story-close]').click();
  await expect(view(page)).toHaveAttribute('data-view', 'path');
});

test('with the count at two, the newest reading goes on with the path\'s first story', async ({ page }) => {
  await muted(page);
  await page.addInitScript((key) => { localStorage.setItem(key, JSON.stringify({ count: 2, dim: false })); }, SLEEP_KEY);
  await page.goto(`${FAMILY_URL}/#${second.route}`);
  await page.locator('[data-story-play]').click();
  await expect(view(page)).toHaveAttribute('data-playing', '');
  await toItsEnd(page);
  await expect(page).toHaveURL(new RegExp(`#${first.route}$`), { timeout: 10_000 });
});

test('the path draws offline', async ({ page, context }) => {
  await page.goto(`${FAMILY_URL}/`);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload();
  await expect(title(page)).toHaveText(newest.title);
  const missing = await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLImageElement>('.path img:not([loading="lazy"])')].map((image) => image.decode().then(() => 0, () => 1))));
  expect(missing.reduce<number>((sum, each) => sum + each, 0)).toBe(0);
});

test('the public build opens on the path too, of its published stories, with nothing to make up at its end', async ({ page }) => {
  await page.goto('/stories/');
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(title(page)).toHaveText(newest.title);
  await expect(page.locator('.path-track i')).toHaveCount(catalog.stories.filter(({ published }) => published !== null).length);
  await page.locator('.path-walk').press('End');
  await expect(title(page)).toHaveText(newest.title);
  await expect(page.locator('.site-header')).toBeVisible();
  await expect(page.locator('.site-footer')).toBeHidden();
  await page.locator('.path-list').click();
  await expect(page.locator('.site-footer')).toBeVisible();
});

test('the public path goes back to the story left unfinished, in the language it was opened in', async ({ page }) => {
  await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: positionKey(second.route), value: JSON.stringify({ t: 12, d: second.duration, at: Date.now() }) });
  await page.goto('/stories/?lang=en');
  await expect(title(page)).toHaveText(second.title);
  await expect(page.locator('.path-action')).toContainText('Continue listening');
  await page.locator('.path-list').click();
  await expect(page).toHaveURL(/\?lang=en#koik-jutud$/);
  await page.locator(`.cards .story-card[href="#${first.route}"]`).click();
  await expect(view(page)).toHaveAttribute('data-view', 'story');
  await page.locator('.story-bar [data-story-close]').click();
  await page.locator('.library .library-back').click();
  await expect(view(page)).toHaveAttribute('data-view', 'path');
  await expect(page).toHaveURL(/\?lang=en$/);
});

test('without motion the path goes straight to the place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${FAMILY_URL}/`);
  await page.locator('.path-walk').press('Home');
  await expect(title(page)).toHaveText(first.title, { timeout: 1000 });
  await expect(page.locator('.path-walker')).toHaveAttribute('data-sheet', 'rest');
});
