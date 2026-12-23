import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { FAMILY_URL, FILM } from './build.ts';

const [filmed, other] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!filmed || !other) throw new Error('the demo needs two stories');

test('a story\'s film loads from YouTube only when it is opened, and is gone when closed', async ({ page }) => {
  const asked: string[] = [];
  await page.route(/youtube/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' });
  });
  await page.goto(`${FAMILY_URL}/#koik-jutud`);
  await page.locator(`a[href="#${filmed.route}"]:visible`).first().click();
  const open = page.locator('.film-button');
  await expect(open).toHaveText('Vaata filmi');
  expect(asked).toEqual([]);

  await open.click();
  const player = page.locator('[data-film] iframe');
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('title', filmed.title);
  expect(asked).toEqual([`https://www.youtube-nocookie.com/embed/${FILM}?autoplay=1&playsinline=1&rel=0`]);
  await page.locator('[data-film-close]').click();
  await expect(player).toHaveCount(0);

  await open.click();
  await expect(player).toBeVisible();
  await page.goBack();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'library');
  await expect(page.locator('[data-film]')).toBeHidden();
  await expect(player).toHaveCount(0);
});

test('the listening view has the film too, and the reading stops for it', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.goto(`${FAMILY_URL}/#${filmed.route}`);
  await page.evaluate(() => { document.querySelectorAll('audio').forEach((audio) => { audio.muted = true; }); });
  await page.locator('[data-story-play]').click();
  await expect(page.locator('body')).toHaveAttribute('data-playing', '');
  await page.getByRole('button', { name: 'Vaata filmi' }).click();
  await expect(page.locator('[data-film] iframe')).toBeVisible();
  await expect(page.locator('body')).not.toHaveAttribute('data-playing');
});

test('the public build has the film and the voice\'s credit too, a story without them neither', async ({ page }) => {
  await page.goto(`/stories/#${other.route}`);
  await expect(page.locator('[data-view="story"] #story-title')).toHaveText(other.title);
  await expect(page.locator('[data-film-open]:visible')).toHaveCount(0);
  await expect(page.locator('[data-story-higgs]')).toBeHidden();
  await page.goto(`/stories/#${filmed.route}`);
  await expect(page.locator('[data-view="story"] #story-title')).toHaveText(filmed.title);
  await expect(page.locator('.film-button')).toBeVisible();
  await expect(page.locator('[data-story-higgs]')).toHaveText('Boson AI\'s Higgs Audio');
});
