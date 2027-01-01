/// <reference lib="webworker" />
// The service worker (estate ADR-031): the shell and the story texts offline, and the audio of
// a story the listener saved. It decides by URL alone, because a cold worker cannot ask the
// cache before it has to answer: unsaved audio (`audio/`) and Cloudflare's own paths
// (`/cdn-cgi/`) are never handled, so they go to the network as if there were no worker.
// build/sw.ts compiles this file, and build/place.ts puts STORIES_SHELL before it.
import { createPartialResponse } from 'workbox-range-requests';
import type { Notice } from '../server/contract.ts';
import { storyPath, viewPath } from './addresses.ts';
import { ROUTE } from './content.ts';
import { COPY } from './copy.ts';
import { shownNotices } from './notices.ts';
import { AUDIO_PREFIX, SAVED_PREFIX, audioCacheName, audioUrl, isShellCache, keepable, shaUnder, shellCacheName, type WorkerShell } from './offline-names.ts';

declare const self: ServiceWorkerGlobalScope;
declare global {
  // Not in TypeScript's lib yet; Chrome and Firefox take it.
  interface NotificationOptions { renotify?: boolean }
}
declare const STORIES_SHELL: WorkerShell;

const BASE = STORIES_SHELL.base;
const SHELL = shellCacheName(STORIES_SHELL.version);
const AUDIO = audioCacheName(STORIES_SHELL.build);
const PRECACHE = new Set(STORIES_SHELL.precache);
/** The pages, also as typed without the closing slash. */
const PAGES = new Set(STORIES_SHELL.pages.flatMap((path) => [path, path.replace(/\/$/, '')]));
/** Files asked for at once in an install, so that a sound started meanwhile is not starved. */
const AT_ONCE = 4;
const NAVIGATION_TIMEOUT_MS = 3000;

// The family's nginx answers an unknown path with index.html, status 200.
const isExpected = (path: string, response: Response) =>
  path === '' || !(response.headers.get('content-type') ?? '').includes('text/html');

// Hashed assets never change under their name, so the HTTP cache may answer them; the rest
// is asked of the server.
async function keep(cache: Cache, path: string): Promise<void> {
  const url = BASE + path;
  const mode: RequestCache = path.startsWith('assets/') ? 'default' : 'reload';
  const response = await fetch(url, { cache: mode, credentials: 'include', redirect: 'manual', priority: 'low' });
  if (!keepable(response) || !isExpected(path, response)) {
    throw new Error(`precache: ${url} answered ${String(response.status)} ${response.type}`);
  }
  await cache.put(url, response);
}

// A deploy deletes old hashed files, so one missing file fails the
// whole install and the previous worker keeps its complete cache.
async function precache(): Promise<void> {
  // A rollback can reinstall the version that is running, whose cache must survive a failure.
  const reinstall = await caches.has(SHELL);
  const cache = await caches.open(SHELL);
  try {
    const left = [...PRECACHE];
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let path = left.shift(); path !== undefined; path = left.shift()) await keep(cache, path);
      }),
    );
    // An older worker that activates during this install prunes this cache.
    if (!(await caches.has(SHELL))) throw new Error(`precache: ${SHELL} was removed during install`);
  } catch (error) {
    if (!reinstall) await caches.delete(SHELL);
    throw error;
  }
}

async function prune(): Promise<void> {
  for (const name of await caches.keys()) {
    if (isShellCache(name) && name !== SHELL) await caches.delete(name);
  }
  const keep = new Set(STORIES_SHELL.audio.map((sha) => audioUrl(BASE, sha)));
  const audio = await caches.open(AUDIO);
  for (const request of await audio.keys()) {
    if (!keep.has(new URL(request.url).pathname)) await audio.delete(request);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(prune().then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if ((event.data as { type?: unknown } | null)?.type === 'skip-waiting') void self.skipWaiting();
});

// Network first, so a deploy shows at once. The answer is not stored: the saved front must stay the
// one whose hashed files are in this cache. The front's copy stands in for every page, since the app reads the address;
// a page the server refuses, as one that is gone (404), is not shown from it, so a withdrawn story does not come back. A redirect away, such as an expired Cloudflare
// Access session, is answered as it came, so the browser follows it at the top level.
async function navigate(request: Request, front: boolean): Promise<Response> {
  const network = fetch(request);
  const cache = await caches.open(SHELL);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error('timeout')); }, NAVIGATION_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([network, timeout]);
    if (response.type === 'opaqueredirect') return response;
    if (keepable(response)) return response;
    if (!front && response.status < 500) return response;
    return (await cache.match(BASE)) ?? response;
  } catch {
    return (await cache.match(BASE)) ?? network;
  } finally {
    clearTimeout(timer);
  }
}

async function shell(request: Request, url: string): Promise<Response> {
  return (await caches.match(url, { cacheName: SHELL })) ?? fetch(request);
}

// A saved story's audio from the cache, with Range answered by slicing the stored response
// (iOS asks for `bytes=0-1` first, then ranges throughout). Not saved: the network copy.
async function saved(request: Request, sha: string): Promise<Response> {
  const url = audioUrl(BASE, sha);
  const cached = await caches.match(url, { cacheName: AUDIO });
  if (!cached) {
    const range = request.headers.get('range');
    return fetch(url, range ? { headers: { range } } : {});
  }
  return request.headers.has('range') ? createPartialResponse(request, cached) : cached;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  const path = url.pathname.slice(BASE.length);
  if (path.startsWith('cdn-cgi/') || path.startsWith(AUDIO_PREFIX)) return;
  const savedSha = shaUnder(path, SAVED_PREFIX);
  if (savedSha) {
    event.respondWith(saved(request, savedSha));
  } else if (request.mode === 'navigate') {
    const front = path === '' || path === 'index.html';
    if (front || PAGES.has(path)) event.respondWith(navigate(request, front));
  } else if (PRECACHE.has(path)) {
    event.respondWith(shell(request, url.pathname));
  }
});

// A push carries nothing (docs/decisions/002 point 4): it wakes the worker, which asks the
// service what is new for this device. The children's phones are in Estonian.

async function showNotices(): Promise<void> {
  const copy = COPY.et;
  let notices: Notice[] = [];
  try {
    const response = await fetch('/api/notices', { credentials: 'same-origin', cache: 'no-store' });
    if (response.ok) notices = ((await response.json()) as { notices: Notice[] }).notices;
  } catch {
    // Offline or refused: the generic notice below still says something is new.
  }
  const shown = shownNotices(notices, copy);
  // A push the user can see must show a notification, so an empty answer shows a generic one.
  if (!shown.length) {
    await self.registration.showNotification(copy.noticeOther, { icon: `${BASE}icon-180.png`, data: { route: null } });
    return;
  }
  await Promise.all(shown.map((each) => self.registration.showNotification(each.title, {
    body: each.body,
    icon: `${BASE}icon-180.png`,
    tag: each.tag,
    renotify: true,
    data: { route: each.route },
  })));
}

self.addEventListener('push', (event) => {
  event.waitUntil(showNotices());
});

// Opens the story the notice names, in the app's own window when one is open.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = (event.notification.data as { route?: unknown } | null)?.route;
  const url = `${BASE}${typeof route === 'string' && ROUTE.test(route) ? storyPath(route) : viewPath('compose')}`;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).pathname.startsWith(BASE));
    // navigate() works only on a window this worker controls; otherwise a new one opens.
    const shown = open ? await open.focus().then(() => open.navigate(url)).catch(() => null) : null;
    if (!shown) await self.clients.openWindow(url);
  })());
});
