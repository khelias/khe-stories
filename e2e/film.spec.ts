import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { FAMILY_URL, FILM } from './build.ts';

const [filmed, other, unfilmed] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!filmed || !other || !unfilmed) throw new Error('the demo needs three stories');

test('a story\'s film loads from YouTube only when it is opened, and is gone when closed', async ({ page }) => {
  const asked: string[] = [];
  await page.route(/youtube/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' });
  });
  await page.goto(`${FAMILY_URL}/#koik-jutud`);
  await page.locator(`a[href="#${filmed.route}"]:visible`).first().click();
  const open = page.locator('[data-story-actions] .action-watch');
  await expect(open).toHaveText('Vaata filmi');
  expect(asked).toEqual([]);

  await open.click();
  const player = page.locator('[data-film] iframe');
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('title', filmed.title);
  expect(asked).toEqual([`https://www.youtube-nocookie.com/embed/${FILM}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(FAMILY_URL)}`]);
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
  await page.goto(`/stories/#${unfilmed.route}`);
  await expect(page.locator('[data-view="story"] #story-title')).toHaveText(unfilmed.title);
  await expect(page.locator('[data-film-open]:visible, [data-story-actions] .action-watch:visible')).toHaveCount(0);
  await expect(page.locator('[data-story-higgs]')).toBeHidden();
  await page.goto(`/stories/#${filmed.route}`);
  await expect(page.locator('[data-view="story"] #story-title')).toHaveText(filmed.title);
  await expect(page.locator('[data-story-actions] .action-watch')).toBeVisible();
  await expect(page.locator('[data-story-higgs]')).toHaveText('Boson AI\'s Higgs Audio');
});

const front = (page: Page) => page.locator('.path-here .actions > :visible');

test('on the path the film stands first, and opening it closes over that place', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.goto(`${FAMILY_URL}/`);
  await expect(page.locator('.path-tagline')).toHaveText('Jänkupere unejutud ja filmid');
  await page.locator('.path-walk').press('Home');
  await expect(front(page)).toHaveText(['Vaata filmi', 'Kuula2 min']);
  await front(page).first().click();
  await expect(page.locator('[data-film] iframe')).toHaveAttribute('src', new RegExp(FILM));
  await expect(page.locator('#film-title')).toHaveText(filmed.title);
  await page.locator('[data-film-close]').click();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'path');
  await expect(front(page).first()).toBeFocused();
});

test('a new story whose film was seen is new no longer', async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>player</title>' }));
  await page.addInitScript((known) => { if (!localStorage.getItem('unejanku:v1:known')) localStorage.setItem('unejanku:v1:known', known); }, JSON.stringify([other.route]));
  await page.goto(`${FAMILY_URL}/`);
  await expect(front(page)).toHaveText(['Ava eesriie']);
  await front(page).click();
  await expect(front(page)).toHaveText(['Vaata filmi', 'Kuula2 min']);
  await front(page).first().click();
  await expect(page.locator('[data-film] iframe')).toBeVisible();
  await page.reload();
  await expect(page.locator('.path-track i').first()).toBeAttached();
  await expect(page.locator('.path-curtain')).toHaveCount(0);
});

test('without the network no button opens a film, and "Kuula" stands first', async ({ page, context }) => {
  await page.goto(`${FAMILY_URL}/`);
  await page.locator('.path-walk').press('Home');
  await expect(front(page)).toHaveText(['Vaata filmi', 'Kuula2 min']);
  const bright = await front(page).first().evaluate((node) => getComputedStyle(node).backgroundColor);
  await front(page).first().focus();
  await context.setOffline(true);
  await expect(front(page)).toHaveText(['Kuula2 min']);
  await expect(front(page)).toHaveCSS('background-color', bright);
  await expect(front(page)).toBeFocused();
  await page.evaluate((route) => { window.location.hash = route; }, filmed.route);
  await expect(page.locator('body')).toHaveAttribute('data-view', 'story');
  await expect(page.locator('[data-watch]:visible')).toHaveCount(0);
  // The listening view's own button too.
  await page.evaluate(() => { document.body.setAttribute('data-listening', ''); });
  await expect(page.locator('.story-film-button')).toBeHidden();
  await page.evaluate(() => { document.body.removeAttribute('data-listening'); });
  await context.setOffline(false);
  await expect(page.locator('[data-story-actions] .action-watch')).toBeVisible();
});

for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 664]] as const) {
  test(`at ${String(width)} px the English buttons stand side by side, with the list on the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/stories/?lang=en');
    // The place with the longest words: a film, and a reading left halfway.
    await page.locator('.path-walk').press('Home');
    await expect(front(page)).toHaveCount(2);
    await page.evaluate(() => { const words = document.querySelector('.path .action-listen span'); if (words) words.textContent = 'Continue listening'; document.querySelector('.path .action-listen small')?.classList.add('is-spare'); });
    // As wide as a phone's own font; a bare Linux falls back to a much wider one.
    await page.addStyleTag({ content: '.pill.action { font-family: Arial, "Liberation Sans" !important; }' });
    const tops = await front(page).evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
    expect(tops[0]).toBe(tops[1]);
    const list = await page.locator('.path-list').boundingBox();
    expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(height);
  });
}

test('on a phone the next place looks in at the edge, and a tap walks there', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/stories/');
  const before = page.locator('.path-peek-before');
  await expect(before).toBeInViewport();
  await expect(page.locator('.path-peek-after')).toBeHidden();
  const name = await before.getAttribute('aria-label');
  await before.click();
  await expect(page.locator('.path-title')).toHaveText(name ?? '');
  await expect(page.locator('.path-peek-after')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.path-peek:visible')).toHaveCount(0);
});

test('the statistics question is asked on the path only, clear of every button', async ({ page }) => {
  await page.goto('/stories/');
  await page.evaluate(() => {
    const panel = document.createElement('section');
    panel.className = 'khe-analytics-consent';
    panel.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:10000;height:54px';
    panel.textContent = 'Kas lubad statistikat?';
    document.body.append(panel);
  });
  const panel = page.locator('.khe-analytics-consent');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const box = await panel.boundingBox();
    for (const button of await page.locator('.path a:visible, .path-peek:visible, .site-header a:visible, .site-header button:visible').all()) {
      const each = await button.boundingBox();
      if (!box || !each) throw new Error('not drawn');
      expect(each.y >= box.y + box.height || each.y + each.height <= box.y).toBe(true);
    }
  }
  await page.evaluate((route) => { window.location.hash = route; }, filmed.route);
  await expect(panel).toBeHidden();
});
