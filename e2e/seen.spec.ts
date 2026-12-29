// A film's end, what is marked as seen, the story that plays, and the way back to the front.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parseCatalog } from '../src/content.ts';
import { positionKey } from '../src/resume.ts';
import { SEEN_KEY } from '../src/seen.ts';
import { SLEEP_KEY } from '../src/sleep.ts';
import { muted, seek } from './audio.ts';
import { FAMILY_CONTENT, FAMILY_URL, FILM, NEXT_FILM, buildE2e } from './build.ts';

const [first, second, silent] = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8'))).stories;
if (!first?.audio || !second?.audio || !silent) throw new Error('the demo needs two stories with audio first, and a third');

const FAMILY_FRONT = `${FAMILY_URL}/`;
const LIST = 'all/';

/** A player that posts this once the page has asked; nothing when null. */
async function player(page: Page, info: object | null): Promise<void> {
  const script = info === null ? '' : `addEventListener('message', () => { parent.postMessage(${JSON.stringify(JSON.stringify({ event: 'infoDelivery', info }))}, '*'); });`;
  await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: `<!DOCTYPE html><title>player</title><script>${script}</script>` }));
}
const ENDED = { playerState: 0, currentTime: 100, duration: 100 };

const seen = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}') as unknown, SEEN_KEY);
const body = (page: Page) => page.locator('body');
const film = (page: Page) => page.locator('[data-film] iframe');
const front = (page: Page) => page.locator('.path-here .actions > :visible');
const card = (page: Page, route: string) => page.locator(`.story-card[href$="/${route}/"]`);

test('a film that ends offers the next, which plays in its place, and marks its story', async ({ page }) => {
  await player(page, ENDED);
  await page.goto(FAMILY_FRONT);
  await page.locator('.path-walk').press('Home');
  await expect(page.locator('.path-title')).toHaveText(first.title);
  await expect(page.locator('.path-seen')).toBeHidden();
  await front(page).first().click();
  const next = page.locator('.film-next');
  await expect(next).toHaveText(`Järgmine film${second.title}`);
  await expect(next).toBeFocused();
  await expect(film(page)).toHaveCount(0);
  expect(await seen(page)).toEqual({ [first.route]: 'film' });

  // The second plays on this time.
  await page.unroute(/youtube/);
  await player(page, { playerState: 1, currentTime: 3, duration: 100 });
  await next.click();
  await expect(film(page)).toHaveAttribute('src', new RegExp(NEXT_FILM));
  await expect(page.locator('#film-title')).toHaveText(second.title);
  await expect(page.locator('[data-film-close]')).toBeFocused();
  await page.locator('[data-film-close]').click();
  expect(await seen(page)).toEqual({ [first.route]: 'film' });
  await expect(page.locator('.path-seen')).toHaveText('Vaadatud');
});

test('the same film again, and round from the last to the first', async ({ page }) => {
  await player(page, ENDED);
  await page.goto(`${FAMILY_FRONT}${second.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await expect(page.locator('.film-next-title')).toHaveText(first.title);
  await page.unroute(/youtube/);
  await player(page, null);
  await page.locator('.film-again').click();
  await expect(film(page)).toHaveAttribute('src', new RegExp(NEXT_FILM));
});

test('a film closed in its last seconds counts, one left halfway does not', async ({ page }) => {
  for (const [time, marks] of [[50, {}], [90, { [first.route]: 'film' }]] as const) {
    await page.unroute(/youtube/);
    await player(page, { playerState: 1, currentTime: time, duration: 100 });
    await page.goto(`${FAMILY_FRONT}${first.route}/`);
    const told = page.evaluate(() => new Promise((resolve) => { window.addEventListener('message', resolve, { once: true }); }).then(() => true));
    await page.locator('[data-story-actions] .action-watch').click();
    await told;
    await page.locator('[data-film-close]').click();
    await expect(page.locator('[data-film]')).toBeHidden();
    // The dialog's `close` event comes a moment after it is gone.
    await page.waitForTimeout(100);
    expect(await seen(page)).toEqual(marks);
  }
});

test('only the player itself is listened to', async ({ page }) => {
  await player(page, null);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await expect(film(page)).toBeVisible();
  await page.evaluate(async (info) => {
    window.postMessage(JSON.stringify({ info }), '*');
    // Another window with the player's address, and the player's window from another address.
    const source = document.querySelector<HTMLIFrameElement>('[data-film] iframe')?.contentWindow ?? null;
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ info }), origin: 'https://www.youtube-nocookie.com', source: window }));
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ info }), origin: 'https://example.com', source }));
    for (const data of ['nope', 'null', '{"info":null}', '{"info":3}']) window.dispatchEvent(new MessageEvent('message', { data, origin: 'https://www.youtube-nocookie.com', source }));
    await new Promise((resolve) => { setTimeout(resolve, 200); });
  }, ENDED);
  await expect(film(page)).toBeVisible();
  expect(await seen(page)).toEqual({});
});

test('a new story whose film came as the next one is new no longer', async ({ page }) => {
  await player(page, ENDED);
  await page.addInitScript(([known]) => { if (!localStorage.getItem('unejanku:v1:known')) localStorage.setItem('unejanku:v1:known', known ?? '[]'); }, [JSON.stringify([first.route, silent.route])]);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await page.locator('.film-next').click();
  await expect(page.locator('.film-next-title')).toHaveText(first.title);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('unejanku:v1:known'))).toContain(second.route);
});

test('without the network the offer closes', async ({ page, context }) => {
  await player(page, ENDED);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await expect(page.locator('.film-end')).toBeVisible();
  await context.setOffline(true);
  await expect(page.locator('[data-film]')).toBeHidden();
  await context.setOffline(false);
});

test('a film that ends without the network leaves nothing to tap', async ({ page }) => {
  await player(page, null);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await expect(film(page)).toBeVisible();
  // The network was lost while the rest was already loaded: no `offline` event comes any more.
  await page.evaluate((info) => {
    Object.defineProperty(navigator, 'onLine', { get: () => false });
    const source = document.querySelector<HTMLIFrameElement>('[data-film] iframe')?.contentWindow ?? null;
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ info }), origin: 'https://www.youtube-nocookie.com', source }));
  }, ENDED);
  await expect(page.locator('[data-film]')).toBeHidden();
  expect(await seen(page)).toEqual({ [first.route]: 'film' });
});

test('on a phone held sideways a long title pushes nothing over anything', async ({ page }) => {
  await player(page, ENDED);
  await page.setViewportSize({ width: 667, height: 331 });
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-actions] .action-watch').click();
  await expect(page.locator('.film-end')).toBeVisible();
  await page.locator('.film-next-title').evaluate((node) => { node.textContent = 'Pikk pealkiri ja kadunud kuuvalguse laul'; });
  const box = async (selector: string) => (await page.locator(selector).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const [label, title, again, picture, bar] = [await box('.film-next-label'), await box('.film-next-title'), await box('.film-again'), await box('.film-next .wide-picture'), await box('.film-bar')];
  expect(label.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(title.y).toBeGreaterThanOrEqual(label.y + label.height);
  expect(again.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(title.x).toBeGreaterThan(picture.x + picture.width);
  expect(again.y + again.height).toBeLessThanOrEqual(331);
  expect(picture.y + picture.height).toBeLessThanOrEqual(331);
});

test('with one film only the same one is offered', async ({ page }) => {
  const file = `${FAMILY_CONTENT}/catalog.json`;
  const before = readFileSync(file, 'utf8');
  try {
    const catalog = JSON.parse(before) as { stories: { film?: string | null }[] };
    for (const story of catalog.stories) if (story.film !== FILM) delete story.film;
    writeFileSync(file, JSON.stringify(catalog));
    buildE2e(FAMILY_CONTENT, 'family');
    await player(page, ENDED);
    await page.goto(`${FAMILY_FRONT}${first.route}/`);
    await page.locator('[data-story-actions] .action-watch').click();
    await expect(page.locator('.film-again')).toBeFocused();
    await expect(page.locator('.film-next')).toHaveCount(0);
  } finally {
    writeFileSync(file, before);
    buildE2e(FAMILY_CONTENT, 'family');
  }
});

test('the list says which stories have a film and which are seen, on the next visit too', async ({ page, context }) => {
  await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: SEEN_KEY, value: JSON.stringify({ [first.route]: 'film', [silent.route]: 'heard' }) });
  await page.goto(`${FAMILY_FRONT}${LIST}`);
  await expect(card(page, first.route)).toHaveAccessibleName(/^Siil, kes otsis und .*Film.*Vaadatud$/);
  await expect(card(page, silent.route)).toHaveAccessibleName(/Kuulatud$/);
  await expect(card(page, second.route).locator('.story-card-film')).toBeVisible();
  await expect(card(page, second.route).locator('.story-card-seen')).toBeHidden();
  await expect(card(page, silent.route).locator('.story-card-film')).toHaveCount(0);
  await page.locator('.app-header [data-lang-option="en"]').click();
  await expect(card(page, first.route)).toHaveAccessibleName(/Watched$/);
  await context.setOffline(true);
  await expect(card(page, first.route).locator('.story-card-film')).toBeHidden();
  await expect(card(page, first.route).locator('.story-card-seen')).toBeVisible();
  await context.setOffline(false);
});

test('a story seen before and left halfway now keeps its tick beside where it goes on', async ({ page }) => {
  await page.addInitScript(({ seenKey, value, key }) => {
    localStorage.setItem(seenKey, value);
    localStorage.setItem(key, JSON.stringify({ t: 30, d: 98.181, at: Date.now() }));
  }, { seenKey: SEEN_KEY, value: JSON.stringify({ [first.route]: 'heard' }), key: positionKey(first.route) });
  await page.goto(`${FAMILY_FRONT}${LIST}`);
  await expect(card(page, first.route)).toHaveAccessibleName(/Jätka 0:30.*Kuulatud$/);
});

test('a reading that cannot be loaded is not said to play', async ({ page }) => {
  await page.route(/\/audio\//, (route) => route.abort());
  await page.goto(FAMILY_FRONT);
  await page.locator('.path-walk').press('Home');
  await expect(page.locator('.path-title')).toHaveText(first.title);
  await page.locator('.path-action').click();
  await expect(page.locator('[data-story-no-reading]')).toBeVisible();
  await expect(page.locator('body')).not.toHaveAttribute('data-listening');
  await page.goBack();
  await expect(page.locator('.path-action')).toHaveText('Kuula2 min');
});

test('a reading heard to its end is marked, one the sleep counter goes on from too', async ({ page }) => {
  await muted(page);
  await page.addInitScript((key) => { localStorage.setItem(key, JSON.stringify({ count: 2, dim: false })); }, SLEEP_KEY);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-play]').click();
  await expect(body(page)).toHaveAttribute('data-playing', '');
  await seek(page, 1);
  await expect(page).toHaveURL(new RegExp(`/${second.route}/(\\?lang=et)?$`), { timeout: 10_000 });
  expect(await seen(page)).toEqual({ [first.route]: 'heard' });
});

test('a reading stopped in its first seconds is not, one stopped in its last is', async ({ page }) => {
  await muted(page);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await page.locator('[data-story-play]').click();
  await expect(body(page)).toHaveAttribute('data-playing', '');
  const pause = () => page.evaluate(() => { document.querySelector('audio')?.pause(); });
  await pause();
  await expect(body(page)).not.toHaveAttribute('data-playing');
  expect(await seen(page)).toEqual({});
  await seek(page, 10);
  await page.evaluate(() => document.querySelector('audio')?.play());
  await expect(body(page)).toHaveAttribute('data-playing', '');
  await pause();
  await expect.poll(() => seen(page)).toEqual({ [first.route]: 'heard' });
});

for (const [build, url, name] of [['family', FAMILY_FRONT, '.app-brand'], ['public', '/stories/', '.site-header__title']] as const) {
  test(`the ${build} header's name leads to the front, and the reading there says it plays`, async ({ page }) => {
    await muted(page);
    await page.goto(`${url}${first.route}/?lang=et`);
    await page.evaluate(() => { document.body.dataset.sameLoad = ''; });
    await page.locator('[data-story-play]').click();
    await expect(body(page)).toHaveAttribute('data-playing', '');
    // The listening view has no header; the list does.
    await page.evaluate(() => { window.location.hash = '#koik-jutud'; });
    await expect(body(page)).toHaveAttribute('data-view', 'library');
    await page.locator(name).click();
    await expect(body(page)).toHaveAttribute('data-view', 'path');
    await expect(page).toHaveURL(/\?lang=et$/);
    await expect(body(page)).toHaveAttribute('data-same-load', '');
    await expect(body(page)).toHaveAttribute('data-playing', '');

    await page.locator('.path-walk').press('Home');
    const listen = page.locator('.path-action');
    await expect(listen).toHaveText('Mängib');
    await page.evaluate(() => { document.querySelector('audio')?.pause(); });
    // Before the ten seconds from which a position is kept.
    await expect(listen).toHaveText(/^Kuula edasi/);
    await page.evaluate(() => document.querySelector('audio')?.play());
    await expect(listen).toHaveText('Mängib');
    const before = await page.evaluate(() => document.querySelector('audio')?.currentTime ?? 0);
    await listen.click();
    await expect(body(page)).toHaveAttribute('data-listening', '');
    expect(await page.evaluate(() => document.querySelector('audio')?.currentTime ?? 0)).toBeGreaterThanOrEqual(before);
    await page.goBack();
    await expect(body(page)).toHaveAttribute('data-view', 'path');
    await page.goBack();
    await expect(body(page)).toHaveAttribute('data-view', 'library');
  });
}

test('the rooms menu beside the name still opens', async ({ page }) => {
  // As a visitor who came from khe.ee, whom the family's frame is shown to.
  await page.addInitScript(() => { sessionStorage.setItem('khe-view:/stories/', String(Date.now())); });
  await page.goto('/stories/');
  await page.locator('.site-header__rooms').click();
  await expect(page.locator('#khe-rooms')).toBeVisible();
  await expect(body(page)).toHaveAttribute('data-view', 'path');
});

test('the name leads from the page on making films too', async ({ page }) => {
  await page.goto('/stories/making-of/');
  await expect(body(page)).toHaveAttribute('data-view', 'making');
  await page.locator('.site-header__title').click();
  await expect(body(page)).toHaveAttribute('data-view', 'path');
});

test('on a story\'s page the film is first and bright, and "Kuula" where there is none', async ({ page, context }) => {
  const actions = page.locator('[data-story-actions] .action:visible');
  const colour = (at: number) => actions.nth(at).evaluate((node) => getComputedStyle(node).backgroundColor);
  await page.goto(`${FAMILY_FRONT}${first.route}/`);
  await expect(actions).toHaveText(['Vaata filmi', 'Kuula2 min']);
  const bright = await colour(0);
  expect(await colour(1)).not.toBe(bright);
  await context.setOffline(true);
  await expect(actions).toHaveText(['Kuula2 min']);
  await expect(actions).toHaveCSS('background-color', bright);
  await context.setOffline(false);
});

test('the front with a mark still fits a phone', async ({ page }) => {
  await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); }, { key: SEEN_KEY, value: JSON.stringify({ [first.route]: 'film' }) });
  for (const [lang, width, height] of [['et', 320, 568], ['en', 320, 568], ['et', 390, 664], ['en', 390, 664]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/stories/?lang=${lang}`);
    await page.locator('.path-walk').press('Home');
    await expect(page.locator('.path-seen')).toBeVisible();
    const list = await page.locator('.path-list').boundingBox();
    expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(height);
    await page.goto(`/stories/${first.route}/?lang=${lang}`);
    const actions = page.locator('[data-story-actions] .action');
    // As wide as a phone's own font; a bare Linux falls back to a much wider one.
    await page.addStyleTag({ content: '.pill.action { font-family: Arial, "Liberation Sans" !important; }' });
    await expect(actions).toHaveCount(2);
    const tops = await actions.evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
    expect(tops[0]).toBe(tops[1]);
  }
});
