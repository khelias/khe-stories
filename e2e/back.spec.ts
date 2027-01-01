import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { SLEEP_KEY } from '../src/sleep.ts';
import { muted, seek } from './audio.ts';
import { FAMILY_URL } from './build.ts';

const [filmed, second] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!filmed?.audio || !second?.audio) throw new Error('the demo needs two stories with audio first');

test('"Back" closes the rooms menu and the film, and then goes where it went before', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.goto('/stories/all/');
  // The frame, menu and all, shows to those who come from khe.ee.
  await page.evaluate(() => { document.documentElement.removeAttribute('data-khe-view'); });
  const menu = page.locator('#khe-rooms');
  await page.locator('.site-header__rooms').click();
  await expect(menu).toBeVisible();
  // The browser tells of an open menu a moment later.
  await page.waitForFunction(() => 'kheLayers' in (window.history.state as object));
  await page.goBack();
  await expect(menu).toBeHidden();
  await page.locator(`a[href$="/${filmed.route}/"]:visible`).first().click();
  const film = page.locator('[data-film]');
  for (const way of ['back', 'button', 'back']) {
    await page.locator('[data-story-actions] .action-watch').click();
    await expect(film).toBeVisible();
    if (way === 'back') await page.goBack();
    else await page.locator('[data-film-close]').click();
    await expect(film).toBeHidden();
    await expect(page.locator('body')).toHaveAttribute('data-view', 'story');
  }
  await page.goBack();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'library');
});

test('"Back" from the sleep sheet keeps the address of the story that the reading went on to', async ({ page }) => {
  await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: SLEEP_KEY, value: JSON.stringify({ count: 2, dim: false }) });
  await muted(page);
  await page.goto(`${FAMILY_URL}/${filmed.route}/`);
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-listening', '');
  await page.locator('[data-sleep-open]').click();
  const sheet = page.locator('[data-sleep-sheet]');
  await expect(sheet).toBeVisible();
  await seek(page, 1);
  await expect(page).toHaveURL(new RegExp(`/${second.route}/`));
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${second.route}/`));
  await expect(page.locator('#story-title')).toHaveText(second.title);
});

test('a story closed by its own link after its film does not come back on "Back"', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.goto('/stories/all/?lang=en');
  await page.goto(`/stories/${filmed.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await page.waitForFunction(() => 'kheLayers' in (window.history.state as object));
  await page.locator('[data-film-close]').click();
  await expect(page.locator('[data-film]')).toBeHidden();
  await page.locator('[data-story-close]:visible').first().click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'path');
  await page.goBack();
  await expect(page).toHaveURL(/all\/\?lang=en$/);
});
