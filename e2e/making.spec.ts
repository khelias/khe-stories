import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { FAMILY_URL, FILM } from './build.ts';

const [filmed] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!filmed) throw new Error('the demo needs a story');

const body = (page: Page) => page.locator('body');
const making = (page: Page) => page.locator('[data-making]');

for (const [build, base] of [['public', '/stories/'], ['family', `${FAMILY_URL}/`]] as const) {
  test(`the ${build} build tells how a film is made, from a story's end and the list, and goes back`, async ({ page }) => {
    await page.goto(`${base}${filmed.route}/`);
    await page.locator('[data-ending]').getByRole('link', { name: 'Kuidas jutust saab film' }).click();
    await expect(body(page)).toHaveAttribute('data-view', 'making');
    await expect(page).toHaveURL(/\/making-of\/(\?lang=et)?$/);
    await expect(page.locator('#making-title')).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(making(page).locator('h2')).toHaveText(['Kõigepealt on jutt', 'Pilv sai paremaks', 'Millega see on tehtud', 'Vaata filme']);
    await expect(making(page).locator('figure').first().locator('img')).toHaveAttribute('alt', 'Siil kuuvalgel');
    await expect(making(page).getByRole('link', { name: 'Lehe lähtekood GitHubis' })).toHaveAttribute('href', 'https://github.com/khelias/khe-stories');
    await making(page).locator('[data-story-close]').click();
    await expect(body(page)).toHaveAttribute('data-view', 'story');

    await page.goto(`${base}all/`);
    await page.locator('.library').getByRole('link', { name: 'Kuidas jutust saab film' }).click();
    await expect(body(page)).toHaveAttribute('data-view', 'making');
    await making(page).locator('[data-story-close]').click();
    await expect(body(page)).toHaveAttribute('data-view', 'library');
  });
}

test('the page changes language with the rest, and plays the films', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.goto(`${FAMILY_URL}/making-of/`);
  await page.locator('[data-lang-option="en"]').click();
  await expect(making(page).locator('h1')).toHaveText('How a story becomes a film');
  await expect(making(page).locator('h2').first()).toHaveText('First comes the story');
  await expect(making(page).locator('figcaption')).toHaveText(['Before', 'After']);
  await making(page).getByRole('button', { name: filmed.title }).click();
  await expect(page.locator('[data-film] iframe')).toHaveAttribute('src', new RegExp(FILM));
  await expect(page.locator('#film-title')).toHaveText(filmed.title);
});

test('offline the page shows its text, without its pictures or the films', async ({ page, context }) => {
  await page.goto(`${FAMILY_URL}/`);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(`${FAMILY_URL}/making-of/`);
  await page.reload();
  await expect(making(page).locator('p').first()).toBeVisible();
  await expect(making(page).locator('.making-films')).toBeHidden();
  await making(page).locator('.making-rows').scrollIntoViewIfNeeded();
  await expect(making(page).locator('figure:visible')).toHaveCount(0);
  await context.setOffline(false);
  await expect(making(page).locator('figure:visible')).toHaveCount(3);
  await expect(making(page).locator('.making-films')).toBeVisible();
});
