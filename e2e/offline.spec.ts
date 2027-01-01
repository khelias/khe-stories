import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { audioCacheName, isShellCache } from '../src/offline-names.ts';
import { buildE2e, E2E_OUT, PUBLIC_CONTENT } from './build.ts';
import { openControlled, saveStory } from './save.ts';

const catalog = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8')));
const [long, short] = catalog.stories.filter((story) => story.audio !== null);
if (!long || !short) throw new Error('the demo needs two stories with audio');
const longSha = long.audio ?? '';
const longRoute = long.route;

test.describe.configure({ mode: 'serial' });

/** A copy of the demo whose catalog no longer publishes the long story. */
function demoWithoutLong(): string {
  const content = mkdtempSync(join(tmpdir(), 'stories-e2e-'));
  cpSync(PUBLIC_CONTENT, content, { recursive: true });
  const changed = { stories: catalog.stories.map((story) => (story.route === longRoute ? { ...story, published: null } : story)) };
  writeFileSync(join(content, 'catalog.json'), JSON.stringify(changed));
  return content;
}

test('the library renders offline after a reload', async ({ page, context }) => {
  await openControlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.story-card')).toHaveCount(catalog.stories.length);
  await page.goto(`/stories/${short.route}/`);
  await expect(page.locator('[data-story-text] p').first()).toBeVisible();
});

test('a saved story plays offline and seeks to 60 s', async ({ page, context }) => {
  await openControlled(page);
  await saveStory(page, `/stories/${long.route}/`);
  await page.goto(`/stories/all/`);
  await expect(page.locator(`.story-card[href$="/${long.route}/"] [data-card-saved]`)).toBeVisible();
  await context.setOffline(true);
  await page.goto(`/stories/${long.route}/`);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await expect(page.locator('audio')).toHaveAttribute('src', `/stories/saved/${longSha}.m4a`);
  const state = await page.evaluate(async () => {
    const audio = document.querySelector('audio');
    if (!audio) throw new Error('no audio');
    const ready = () =>
      new Promise<void>((resolve) => {
        const done = () => { if (audio.readyState >= 3) resolve(); };
        audio.addEventListener('canplay', done);
        done();
      });
    audio.muted = true;
    await audio.play();
    await ready();
    audio.currentTime = 60;
    await new Promise((resolve) => audio.addEventListener('seeked', resolve, { once: true }));
    await ready();
    return { readyState: audio.readyState, time: audio.currentTime };
  });
  expect(state.readyState).toBeGreaterThanOrEqual(3);
  expect(state.time).toBeGreaterThanOrEqual(59.5);
});

test('a Range request to a saved story answers 206 with 100 bytes', async ({ page }) => {
  await openControlled(page);
  await saveStory(page, `/stories/${long.route}/`);
  const answer = await page.evaluate(async (sha) => {
    const response = await fetch(`/stories/saved/${sha}.m4a`, { headers: { Range: 'bytes=100-199' } });
    return { status: response.status, range: response.headers.get('content-range'), length: (await response.arrayBuffer()).byteLength };
  }, longSha);
  expect(answer.status).toBe(206);
  expect(answer.length).toBe(100);
  expect(answer.range).toMatch(/^bytes 100-199\/\d+$/);
});

test('unsaved audio does not go through the service worker', async ({ page }) => {
  await openControlled(page, `/stories/all/`);
  const audio = page.waitForResponse((response) => response.url().includes(`/stories/audio/${short.audio ?? ''}.m4a`));
  await page.locator(`.story-card[href$="/${short.route}/"]`).click();
  expect((await audio).fromServiceWorker()).toBe(false);
});

test('an update without a story removes its text and saved audio', async ({ page }) => {
  await openControlled(page);
  await saveStory(page, `/stories/${long.route}/`);
  const before = await page.evaluate(() => caches.keys());
  const content = demoWithoutLong();
  try {
    buildE2e(content);
    await page.goto('/stories/');
    const oldShell = before.find(isShellCache);
    // A poll may land while the new worker takes over and the page navigates.
    const shells = async () => {
      try {
        return (await page.evaluate(() => caches.keys())).filter(isShellCache);
      } catch {
        return [];
      }
    };
    await expect.poll(shells, { timeout: 15_000 }).toEqual([expect.not.stringMatching(oldShell ?? '')]);
    await page.waitForLoadState();
    expect(await page.evaluate(() => caches.keys())).toContain(audioCacheName('public'));
    const left = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
      }
      return urls;
    });
    expect(left.filter((path) => path.includes(long.route) || path.includes(longSha))).toEqual([]);
    await expect(page.locator('.story-card')).toHaveCount(catalog.stories.length - 1);
  } finally {
    buildE2e(PUBLIC_CONTENT);
  }
});

/** A shell file the worker asks the server for afresh; hashed assets may come from the HTTP cache. */
const BROKEN = 'icon-192.png';

/**
 * The page under its worker, then a deploy whose shell file `breakIt` makes unusable: the new
 * worker's install must fail and leave no cache, with the old worker still in control.
 */
async function failedInstall(page: Page, breakIt: () => void | Promise<void>): Promise<void> {
  await openControlled(page);
  const before = (await page.evaluate(() => caches.keys())).filter(isShellCache);
  expect(before).toHaveLength(1);
  const content = demoWithoutLong();
  try {
    buildE2e(content);
    await breakIt();
    // The state the new worker's install ends in: `redundant` when it failed. The listener
    // comes first, since a fast failure can end before update() resolves.
    const update = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return 'no registration';
      const found = new Promise<ServiceWorker | null>((resolve) => {
        registration.addEventListener('updatefound', () => { resolve(registration.installing); }, { once: true });
      });
      await registration.update();
      const worker = await Promise.race([found, new Promise<null>((resolve) => setTimeout(resolve, 5000, null))]);
      if (!worker) return 'no new worker';
      while (worker.state === 'installing' || worker.state === 'parsed') {
        await new Promise((resolve) => worker.addEventListener('statechange', resolve, { once: true }));
      }
      return worker.state;
    });
    expect(update).toBe('redundant');
    expect((await page.evaluate(() => caches.keys())).filter(isShellCache)).toEqual(before);
    expect(await page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
  } finally {
    buildE2e(PUBLIC_CONTENT);
  }
}

test('an install whose precache gets a 404 leaves no shell cache and the old worker in control', async ({ page, context }) => {
  await failedInstall(page, async () => {
    await context.route(`**/stories/${BROKEN}`, (route) => route.fulfill({ status: 404 }));
  });
});

test('the front opens offline after a deploy whose worker is not installed, as it was saved', async ({ page, context }) => {
  await openControlled(page);
  const front = () => page.evaluate(async () => (await caches.match('/stories/'))?.text());
  const before = await front();
  const content = demoWithoutLong();
  try {
    buildE2e(content);
    await context.route(`**/stories/${BROKEN}`, (route) => route.fulfill({ status: 404 }));
    await page.goto('/stories/all/');
    await page.goto('/stories/');
    // The new front came from the network; the saved one is still the old build's.
    expect((await page.content()).includes(`"route":"${longRoute}"`)).toBe(false);
    expect((await front()) === before).toBe(true);
    await context.setOffline(true);
    await page.goto('/stories/all/');
    await expect(page.locator('.story-card')).toHaveCount(catalog.stories.length);
  } finally {
    buildE2e(PUBLIC_CONTENT);
  }
});

test('an install whose precache gets the page for a missing file fails the same way', async ({ page }) => {
  // The server, like nginx, answers a missing path with index.html and status 200.
  await failedInstall(page, () => {
    rmSync(join(E2E_OUT.public, BROKEN));
  });
});
