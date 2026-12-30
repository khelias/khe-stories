// A story's text that failed to load is asked for again when the story is opened next, or
// while it is open, when the network returns.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';

const [story] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!story) throw new Error('the demo has no story');

// Without the worker every text goes to the network, where the route below sees it.
test.use({ serviceWorkers: 'block' });

test('a text that failed once comes on the next opening', async ({ page }) => {
  let down = true;
  await page.route(new RegExp(`/assets/${story.route}-[0-9a-f]+\\.json$`), (route) => (down ? route.abort() : route.continue()));
  await page.goto('/stories/all/');
  await page.locator(`.story-card[href$="/${story.route}/"]`).click();
  await expect(page.locator('.story-text-failed')).toBeVisible();
  down = false;
  await page.locator('.story-bar [data-story-close]').click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'library');
  await page.locator(`.story-card[href$="/${story.route}/"]`).click();
  await expect(page.locator('[data-story-text] p:not(.story-text-failed)').first()).toBeVisible();
  await expect(page.locator('.story-text-failed')).toHaveCount(0);
  await expect(page.locator('[data-story-line]')).not.toContainText('Jutu teksti');
});

test('a text that failed comes to the open story when the network returns', async ({ page, context }) => {
  let down = true;
  await page.route(new RegExp(`/assets/${story.route}-[0-9a-f]+\\.json$`), (route) => (down ? route.abort() : route.continue()));
  await page.goto('/stories/all/');
  await page.locator(`.story-card[href$="/${story.route}/"]`).click();
  await expect(page.locator('.story-text-failed')).toBeVisible();
  await context.setOffline(true);
  down = false;
  await context.setOffline(false);
  await expect(page.locator('[data-story-text] p:not(.story-text-failed)').first()).toBeVisible();
  await expect(page.locator('.story-text-failed')).toHaveCount(0);
});
