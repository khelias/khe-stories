import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { SLEEP_KEY } from '../src/sleep.ts';
import { FAMILY_CONTENT, FAMILY_URL, FILM, buildE2e } from './build.ts';

const [filmed, second] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!filmed?.audio || !second?.audio) throw new Error('the demo needs two stories with audio first');

const body = (page: Page) => page.locator('body');
const ending = (page: Page) => page.locator('[data-ending]');

async function muted(page: Page, sleep = { count: 1, dim: false }): Promise<void> {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, value);
    document.addEventListener('DOMContentLoaded', () => { const audio = document.querySelector('audio'); if (audio) audio.muted = true; });
  }, { key: SLEEP_KEY, value: JSON.stringify(sleep) });
}

async function listenToTheEnd(page: Page): Promise<void> {
  await page.locator('[data-story-play]').click();
  await expect(body(page)).toHaveAttribute('data-listening', '');
  await page.evaluate(async () => {
    const audio = document.querySelector('audio');
    if (!audio) throw new Error('no audio');
    if (!Number.isFinite(audio.duration)) await new Promise((resolve) => audio.addEventListener('loadedmetadata', resolve, { once: true }));
    audio.currentTime = audio.duration - 1;
  });
  await page.waitForFunction(() => document.querySelector('audio')?.ended);
}

test('under the text stands the next story, wrapping to the first, with its film first', async ({ page }) => {
  await muted(page);
  await page.goto(`${FAMILY_URL}/#koik-jutud`);
  await page.locator(`.cards a[href="#${second.route}"]`).click();
  await expect(ending(page).locator('h3')).toHaveText(filmed.title);
  await expect(ending(page).locator('.wide-picture img')).toHaveAttribute('src', /still-siil-otsis-und-/);
  await expect(ending(page).locator('.actions > :visible')).toHaveText(['Vaata filmi', /^Kuula/]);
  await ending(page).locator('.action-watch').click();
  await expect(page.locator('[data-film] iframe')).toHaveAttribute('src', new RegExp(FILM));
  await expect(page.locator('#film-title')).toHaveText(filmed.title);
  await page.locator('[data-film-close]').click();

  // It takes this story's place: closing goes back to where the first was opened.
  await ending(page).locator('.action-listen').click();
  await expect(page).toHaveURL(new RegExp(`#${filmed.route}$`));
  await expect(body(page)).toHaveAttribute('data-playing', '');
  await expect(page.locator('.dock-play')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator('.story-bar [data-story-close]').click();
  await expect(body(page)).toHaveAttribute('data-view', 'library');
});

test('a reading that ends with none to follow gives way to the story\'s end', async ({ page }) => {
  await muted(page);
  await page.goto(`${FAMILY_URL}/#${filmed.route}`);
  await listenToTheEnd(page);
  await expect(body(page)).not.toHaveAttribute('data-listening');
  await expect(ending(page).locator('h3')).toBeInViewport();
  await expect(ending(page).locator('h3')).toHaveText(second.title);
  await expect(page.locator('#ending-title')).toBeFocused();
});

test('a reading that ends behind another view leaves that view where it is', async ({ page }) => {
  await muted(page);
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto(`${FAMILY_URL}/#koik-jutud`);
  await page.locator(`.cards a[href="#${filmed.route}"]`).click();
  await page.locator('[data-story-play]').click();
  await page.locator('[data-whole-button]').click();
  await expect(body(page)).toHaveAttribute('data-whole-text', '');
  await page.goBack();
  await expect(body(page)).toHaveAttribute('data-view', 'library');
  await page.evaluate(() => { window.scrollTo(0, 200); });
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await page.evaluate(() => { const audio = document.querySelector('audio'); if (audio) audio.currentTime = audio.duration - 0.5; });
  await page.waitForFunction(() => document.querySelector('audio')?.ended);
  await expect(body(page)).not.toHaveAttribute('data-listening');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('under the dim the screen stays dark, until a tap lifts it', async ({ page }) => {
  await muted(page, { count: 1, dim: true });
  await page.goto(`${FAMILY_URL}/#${filmed.route}`);
  await listenToTheEnd(page);
  await expect(page.locator('[data-dim]')).toBeVisible();
  await expect(body(page)).toHaveAttribute('data-listening', '');
  await page.locator('[data-dim]').click();
  await expect(page.locator('[data-dim]')).toBeHidden();
  await expect(ending(page).locator('h3')).toBeInViewport();
});

test('the sleep counter passes over a story marked alone, which a tap still reaches', async ({ page }) => {
  const file = `${FAMILY_CONTENT}/catalog.json`;
  const before = readFileSync(file, 'utf8');
  try {
    const catalog = JSON.parse(before) as { stories: { route: string; alone?: boolean }[] };
    for (const story of catalog.stories) if (story.route === second.route) story.alone = true;
    writeFileSync(file, JSON.stringify(catalog));
    buildE2e(FAMILY_CONTENT, 'family');
    await muted(page, { count: 2, dim: true });
    await page.goto(`${FAMILY_URL}/#${filmed.route}`);
    await expect(ending(page).locator('h3')).toHaveText(second.title);
    // No other story has a reading, so nothing follows.
    await listenToTheEnd(page);
    await expect(page.locator('[data-dim]')).toBeVisible();
    await page.locator('[data-dim]').click();
    await expect(body(page)).not.toHaveAttribute('data-listening');
    await expect(page).toHaveURL(new RegExp(`#${filmed.route}$`));
  } finally {
    writeFileSync(file, before);
    buildE2e(FAMILY_CONTENT, 'family');
  }
});
