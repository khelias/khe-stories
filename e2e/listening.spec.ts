import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { LIST_HASH } from '../src/offline-names.ts';
import { positionKey } from '../src/resume.ts';
import { SLEEP_KEY } from '../src/sleep.ts';
import { FAMILY_URL } from './build.ts';

const catalog = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8')));
const withAudio = catalog.stories.filter((story) => story.audio !== null);
const [first, second] = withAudio;
const textOnly = catalog.stories.find((story) => story.audio === null);
if (!first || !second || !textOnly) throw new Error('the demo needs two stories with audio and one without');

/** Mutes the page's audio so a test can play it. */
async function muted(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { const audio = document.querySelector('audio'); if (audio) audio.muted = true; });
  });
}

const playing = (page: Page) => page.evaluate(() => {
  const audio = document.querySelector('audio');
  return { paused: audio?.paused ?? true, time: audio?.currentTime ?? 0 };
});

/** Jumps to a second before the end, so `ended` comes soon. */
async function nearEnd(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const audio = document.querySelector('audio');
    if (!audio) throw new Error('no audio');
    if (!Number.isFinite(audio.duration)) await new Promise((resolve) => audio.addEventListener('loadedmetadata', resolve, { once: true }));
    audio.currentTime = audio.duration - 1;
  });
}

test('playing a story turns its page into the listening view, and pausing keeps it', async ({ page }) => {
  await muted(page);
  await page.goto(`/stories/#${first.route}`);
  await expect(page.locator('body')).not.toHaveAttribute('data-listening');
  await expect(page.locator('.dock')).toBeHidden();
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
  await expect(page.locator('.dock')).toBeVisible();
  await expect(page.locator('.story-line')).toBeVisible();
  await expect(page.locator('.story-line')).not.toBeEmpty();
  // The sentence changes every few seconds, so a screen reader is not told of each one.
  await expect(page.locator('.story-line')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.dock-ai')).toBeVisible();
  const night = () => page.locator('.story').evaluate((story) => Number(getComputedStyle(story).getPropertyValue('--night')));
  expect(await night()).toBe(0);
  await page.locator('[data-player-seek]').evaluate((seek: HTMLInputElement) => { seek.value = String(Number(seek.max) * 0.8); seek.dispatchEvent(new Event('input')); });
  await expect.poll(night).toBeGreaterThan(0.5);
  await expect(page.locator('.story-text')).toBeHidden();
  await page.locator('[data-whole-button]').click();
  await expect(page.locator('.story-line')).toBeHidden();
  await expect(page.locator('.story-text p.is-current')).toHaveCount(1);
  await expect(page.locator('.story-text p.is-current')).toBeInViewport();
  await page.locator('[data-whole-button]').click();
  await expect(page.locator('.story-line')).toBeVisible();
  await page.locator('.dock [data-player-play]').click();
  await expect(page.locator('body')).not.toHaveAttribute('data-playing');
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
});

test('a keyboard goes on where the new view begins', async ({ page }) => {
  await muted(page);
  const heading = (id: string) => page.locator(`#${id}`);
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('body')).toHaveAttribute('data-view', 'path');
  // Nothing is taken when the page opens.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.locator('.path-list').press('Enter');
  await expect(heading('series-title')).toBeFocused();
  await page.locator(`.story-card[href="#${first.route}"]`).press('Enter');
  await expect(heading('story-title')).toBeFocused();
  await page.locator('[data-story-play]').press('Enter');
  const pause = page.locator('.dock [data-player-play]');
  await expect(pause).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-playing', '');
  await page.keyboard.press('Space');
  await expect(page.locator('body')).not.toHaveAttribute('data-playing');
  await page.locator('.story-back').press('Enter');
  await expect(heading('series-title')).toBeFocused();
  await page.locator('.library .library-back').press('Enter');
  const go = page.locator('.path-action');
  await expect(go).toBeFocused();
  await go.press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
  await expect(pause).toBeFocused();
});

test('a day scene is dimmed while listening, and only then', async ({ page }) => {
  await muted(page);
  const scene = (colour: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${colour}"/></svg>`;
  const image = page.locator('[data-story-picture] img');
  const filter = () => image.evaluate((node) => getComputedStyle(node).filter);
  for (const [colour, day] of [['#e8f0ff', true], ['#1b2560', false]] as const) {
    await page.unrouteAll();
    await page.route('**/assets/*.{svg,webp}', (route) => route.fulfill({ contentType: 'image/svg+xml', body: scene(colour) }));
    await page.goto('about:blank');
    await page.goto(`/stories/#${first.route}`);
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    await expect.poll(() => page.locator('[data-story-picture]').evaluate((box) => box.hasAttribute('data-day'))).toBe(day);
    expect(await filter()).toBe('none');
    await page.locator('[data-story-play]').click();
    await expect(page.locator('body')).toHaveAttribute('data-listening', '');
    expect(await filter()).toBe(day ? 'brightness(0.6)' : 'none');
  }
});

test('nothing lies over the picture under the clock on the path and while listening', async ({ page }) => {
  await muted(page);
  const backing = () => page.evaluate(() => { const { display, opacity } = getComputedStyle(document.body, '::before'); return display === 'none' ? 0 : Number(opacity); });
  await page.goto(FAMILY_URL);
  await expect(page.locator('body')).toHaveAttribute('data-view', 'path');
  expect(await backing()).toBe(0);
  await page.goto(`${FAMILY_URL}/#${first.route}`);
  await expect(page.locator('body')).toHaveAttribute('data-view', 'story');
  await expect.poll(backing).toBe(0);
  // the text goes under the clock
  await page.setViewportSize({ width: 390, height: 500 });
  await page.evaluate(() => { window.scrollTo(0, 120); });
  await expect.poll(backing).toBe(1);
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
  expect(await backing()).toBe(0);
});

test('a story without audio has no player', async ({ page }) => {
  await page.goto(`/stories/#${textOnly.route}`);
  await expect(page.locator('[data-story-text] p').first()).toBeVisible();
  await expect(page.locator('[data-story-play]')).toBeHidden();
  await expect(page.locator('.dock')).toBeHidden();
  await expect(page.locator('[data-story-no-reading]')).toBeVisible();
});

test('the mini player in the library goes back to the story', async ({ page }) => {
  await muted(page);
  await page.goto(`/stories/${LIST_HASH}`);
  await expect(page.locator('[data-mini]')).toBeHidden();
  await page.locator(`.story-card[href="#${second.route}"]`).click();
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-playing', '');
  await page.locator('.story-bar [data-story-close]').click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'library');
  const mini = page.locator('[data-mini]');
  await expect(mini).toBeVisible();
  await expect(mini.locator('.mini-title')).toHaveText(second.title);
  await mini.locator('[data-mini-link]').click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'story');
  await expect(page).toHaveURL(new RegExp(`#${second.route}$`));
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
});

test('with the count at two, the next story plays from its start, and the one after it stops', async ({ page }) => {
  await muted(page);
  await page.addInitScript(({ sleepKey, key }) => {
    localStorage.setItem(sleepKey, JSON.stringify({ count: 2, dim: false }));
    // A stored place in the next story, which a chained start ignores.
    localStorage.setItem(key, JSON.stringify({ t: 12, d: 36.699, at: Date.now() }));
  }, { sleepKey: SLEEP_KEY, key: positionKey(second.route) });
  await page.goto(`/stories/#${first.route}`);
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-playing', '');
  await nearEnd(page);
  await expect(page).toHaveURL(new RegExp(`#${second.route}$`), { timeout: 10_000 });
  await expect(page.locator('#story-title')).toHaveText(second.title);
  await expect.poll(async () => (await playing(page)).paused).toBe(false);
  expect((await playing(page)).time).toBeLessThan(5);
  await nearEnd(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-playing', { timeout: 10_000 });
  await page.waitForTimeout(500);
  await expect(page.locator('#story-title')).toHaveText(second.title);
  expect((await playing(page)).paused).toBe(true);
});

test('the family build switches its language with its own header buttons', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('.app-header')).toBeVisible();
  await page.locator('.app-header [data-lang-option="en"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.app-header [data-lang-option="en"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.library-note')).toHaveText('New stories will come here over time.');
  await expect(page.locator('.app-footer [data-link="privacy"]')).toHaveAttribute('href', 'https://khe.ee/privacy?lang=en');
});

test('the public build keeps its bunny and name in both languages, names its code link, and says it holds a few of the stories', async ({ page }) => {
  await page.goto(`/stories/${LIST_HASH}`);
  const title = page.locator('.site-header__title');
  for (const [lang, name, code, note] of [['et', 'Unejänku', 'Kood GitHubis', 'Siin on mõned jutud kogust, ülejäänud jäävad perele. Perele'], ['en', 'Sleepy Bunny', 'Code on GitHub', 'These are a few stories from the collection; the rest stay with the family. For family']] as const) {
    await page.locator(`.site-header [data-lang-option="${lang}"]`).click();
    await expect(title).toHaveText(name);
    await expect(title.locator('.site-header__logo')).toHaveCSS('background-image', /^url\(/);
    await expect(page.locator('.site-header__menu-code')).toHaveText(code);
    await expect(page.locator('.site-footer__code')).toHaveText(code);
    await expect(page.locator('.library-note')).toHaveText(note);
    await expect(page.locator('.library-note a')).toHaveAttribute('href', `https://stories.khe.ee/?lang=${lang}`);
  }
});

test('a ?lang from a link is shown and not stored, and a press is remembered', async ({ page }) => {
  await page.goto(`${FAMILY_URL}/?lang=en`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('app_locale'))).toBeNull();
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'et');
  await page.locator('.app-header [data-lang-option="en"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('app_locale'))).toBe('en');
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
