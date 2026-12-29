import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { buildMaking, buildPath, checkArt, checkPathWebp, checkShareJpeg, checkWebp, checkWideWebp, ContentError, parseCatalog, parseCompose, parseMaking, parsePath, parseStory, storiesFor, type BuildName, type Catalog, type CatalogEntry, type Compose, type Making, type PageContent, type Story, type StoryPath } from '../src/content.ts';
import { RESERVED } from '../src/addresses.ts';
import { pagesOf } from './pages.ts';
import { AUDIO_FILE, AUDIO_PREFIX, shaUnder } from '../src/offline-names.ts';

interface LoadedStory {
  readonly entry: CatalogEntry;
  readonly story: Story;
  /** The JSON written for the page, byte for byte. */
  readonly json: string;
  /** Where it is served under the base: a hashed asset, so a changed text is a new URL. */
  readonly file: string;
  /** The story's picture, checked, and where it is served; null draws the app's fallback. */
  readonly picture: Picture | null;
  /** A frame of the story's film, checked; null without one. */
  readonly still: Picture | null;
  /** What a chat shows beside a link to the story, `share/<route>.jpg`; null without one. */
  readonly share: Picture | null;
}

interface Picture {
  readonly body: Uint8Array;
  readonly type: string;
  readonly file: string;
}

export interface Content {
  readonly catalog: Catalog;
  readonly stories: readonly LoadedStory[];
  /** What the compose view offers; null without `compose.json`, which only the family build reads. */
  readonly compose: Compose | null;
  /** The path the build opens on, with its pictures' addresses under the base. */
  readonly path: StoryPath;
  readonly pathPictures: readonly Picture[];
  /** How a film is made, with its pictures' addresses; null without `making.json`. */
  readonly making: Making | null;
  readonly makingPictures: readonly Picture[];
}

const hashOf = (source: string | Uint8Array) => createHash('sha256').update(source).digest('hex').slice(0, 10);

function readBytes(path: string): Buffer {
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  return readFileSync(path);
}

const readText = (path: string) => readBytes(path).toString('utf8');

const PICTURE_TYPES = { svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg' } as const;
const stem = (name: string) => name.slice(0, name.lastIndexOf('.'));
const extensionOf = (name: string) => name.slice(name.lastIndexOf('.') + 1) as keyof typeof PICTURE_TYPES;

/** A picture the catalog names, checked by its kind; the catalog's check has its extension. */
function readArt(dir: string, name: string): Picture {
  const body = readBytes(join(dir, 'art', name));
  const extension = extensionOf(name);
  if (extension === 'webp') checkWebp(body, `art/${name}`);
  else checkArt(body.toString('utf8'), `art/${name}`);
  return { body, type: PICTURE_TYPES[extension], file: `assets/${stem(name)}-${hashOf(body)}.${extension}` };
}

/** A picture of `folder`, checked, and served as `<prefix>-<hash>` with its extension. */
function readPicture(dir: string, folder: string, name: string, prefix: string, check: (bytes: Uint8Array, where: string) => void): Picture {
  const body = readBytes(join(dir, folder, name));
  check(body, `${folder}/${name}`);
  const extension = extensionOf(name);
  return { body, type: PICTURE_TYPES[extension], file: `assets/${prefix}-${hashOf(body)}.${extension}` };
}

/** Reads each picture once, however often it is named; `address` gives where it is served. */
function pictureShelf(base: string, read: (name: string) => Picture): { address: (name: string) => string; all: () => Picture[] } {
  const pictures = new Map<string, Picture>();
  return {
    address(name) {
      const picture = pictures.get(name) ?? read(name);
      pictures.set(name, picture);
      return `${base}${picture.file}`;
    },
    all: () => [...pictures.values()],
  };
}

/** A story's share picture, which only the public build's pages name. */
function readShare(dir: string, build: BuildName, route: string): Picture | null {
  const name = `${route}.jpg`;
  if (build !== 'public' || !existsSync(join(dir, 'share', name))) return null;
  return readPicture(dir, 'share', name, `share-${route}`, checkShareJpeg);
}

const readJson = (path: string) => JSON.parse(readText(path)) as unknown;

/** The large pictures of films and their making, and the share pictures, which the worker leaves
 *  to the network: the page shows its text without them. */
export const onlinePictures = ({ stories, makingPictures }: Content): Picture[] => [...stories.flatMap(({ still, share }) => [still, share]), ...makingPictures].filter((picture) => picture !== null);

/** Every file the build writes for its stories, by path under the base, with its type. */
export const servedFiles = (content: Content) => new Map<string, { type: string; body: string | Uint8Array }>([
  ...content.stories.flatMap(({ file, json, picture }) => [
    [file, { type: 'application/json', body: json }] as const,
    ...(picture ? [[picture.file, picture] as const] : []),
  ]),
  ...[...content.pathPictures, ...onlinePictures(content)].map((picture) => [picture.file, picture] as const),
]);

/** `compose.json` holds the family's names, so the public build fails rather than ship it. */
function readCompose(dir: string, build: BuildName): Compose | null {
  const path = join(dir, 'compose.json');
  if (!existsSync(path)) return null;
  if (build === 'public') throw new ContentError('compose.json is in the content of the public build, which must not hold it');
  return parseCompose(readJson(path));
}

/** The path with places only for the stories the build holds, and the pictures it uses, each checked. */
function readPath(dir: string, base: string, routes: ReadonlySet<string>): Pick<Content, 'path' | 'pathPictures'> {
  const pictures = pictureShelf(base, (name) => readPicture(dir, 'path', name, `path-${stem(name)}`, checkPathWebp));
  const path = buildPath(parsePath(readJson(join(dir, 'path.json'))), routes, pictures.address);
  return { path, pathPictures: pictures.all() };
}

/** The page on how a film is made, for either build whose content has it. */
function readMaking(dir: string, base: string): Pick<Content, 'making' | 'makingPictures'> {
  const file = join(dir, 'making.json');
  if (!existsSync(file)) return { making: null, makingPictures: [] };
  const pictures = pictureShelf(base, (name) => readPicture(dir, 'making', name, `making-${stem(name)}`, checkWideWebp));
  const making = buildMaking(parseMaking(readJson(file)), pictures.address);
  return { making, makingPictures: pictures.all() };
}

/** A content directory's stories for one build, every file checked. */
export function loadContent(dir: string, build: BuildName, base: string): Content {
  const compose = readCompose(dir, build);
  const catalog = parseCatalog(readJson(join(dir, 'catalog.json')));
  const stories = storiesFor(build, catalog).map((entry) => {
    if (RESERVED.has(entry.route)) throw new ContentError(`the route ${entry.route} is an address of the app's own`);
    const story = parseStory(readJson(join(dir, 'stories', `${entry.route}.json`)), entry);
    const json = JSON.stringify(story);
    const picture = entry.art === null ? null : readArt(dir, entry.art);
    const still = entry.still === null ? null : readPicture(dir, 'stills', entry.still, `still-${entry.route}`, checkWideWebp);
    return { entry, story, json, file: `assets/${entry.route}-${hashOf(json)}.json`, picture, still, share: readShare(dir, build, entry.route) };
  });
  return { catalog: { stories: stories.map(({ entry }) => entry) }, stories, compose, ...readPath(dir, base, new Set(stories.map(({ entry }) => entry.route))), ...readMaking(dir, base) };
}

/** Serves `audio/<sha256>.m4a` from the content directory with Range, as nginx does. */
export function serveAudio(dir: string, sha: string, request: IncomingMessage, response: ServerResponse): void {
  const path = join(dir, 'audio', `${sha}.m4a`);
  if (!AUDIO_FILE.test(`${sha}.m4a`) || !existsSync(path)) {
    response.statusCode = 404;
    response.end();
    return;
  }
  const size = statSync(path).size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Content-Type', 'audio/mp4');
  if (!range) {
    response.setHeader('Content-Length', String(size));
    createReadStream(path).pipe(response);
    return;
  }
  const [, from = '', to = ''] = range;
  const start = from === '' ? Math.max(0, size - Number(to)) : Number(from);
  const end = from === '' || to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (start > end || start >= size) {
    response.statusCode = 416;
    response.setHeader('Content-Range', `bytes */${String(size)}`);
    response.end();
    return;
  }
  response.statusCode = 206;
  response.setHeader('Content-Range', `bytes ${String(start)}-${String(end)}/${String(size)}`);
  response.setHeader('Content-Length', String(end - start + 1));
  createReadStream(path, { start, end }).pipe(response);
}

const CONTENT_BLOCK = /<script type="application\/json" id="stories-content" data-build="(public|family)">(?=<\/script>)/;

/** Where the stories go in a page made without them. */
export const emptyBlock = (build: BuildName) => `<script type="application/json" id="stories-content" data-build="${build}"></script>`;

/** Which build a page without its stories is, from its content block. */
export function builtFor(html: string): BuildName {
  const build = CONTENT_BLOCK.exec(html)?.[1];
  if (build !== 'public' && build !== 'family') throw new Error('index.html has no empty stories-content block');
  return build;
}

/** The page with its stories: each catalog entry with the URLs of its story JSON and its picture, the compose
 *  view's choices or null, the path, and how a film is made or null. */
export function fillPage(html: string, { stories, compose, path, making }: Content, base: string): string {
  const content: PageContent = {
    stories: stories.map(({ entry, file, picture, still }) => ({ ...entry, data: `${base}${file}`, picture: picture && `${base}${picture.file}`, stillPicture: still && `${base}${still.file}` })),
    compose,
    path,
    making,
  };
  builtFor(html);
  // No `<` in the JSON, so nothing in a story ends the block.
  return html.replace(CONTENT_BLOCK, (open) => open + JSON.stringify(content).replaceAll('<', '\\u003c'));
}

/** The dev server's stories: the page filled and the files served from the content directory, the audio too.
 *  A build holds no stories; build/place.ts adds them. */
export function contentPlugin(build: BuildName, base: string, contentDir: string): Plugin {
  const dir = resolve(contentDir);
  let content: Content | null = null;
  const load = () => (content ??= loadContent(dir, build, base));
  return {
    name: 'stories-content',
    apply: 'serve',
    transformIndexHtml: { order: 'post', handler: (html) => fillPage(html, load(), base) },
    configureServer(server) {
      server.watcher.add(dir);
      server.watcher.on('all', (_, path) => {
        if (!path.startsWith(dir)) return;
        content = null;
        server.ws.send({ type: 'full-reload' });
      });
      server.middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? '/', 'http://localhost').pathname;
        const relative = path.startsWith(base) ? path.slice(base.length) : '';
        const sha = shaUnder(relative, AUDIO_PREFIX);
        if (sha) return serveAudio(dir, sha, request, response);
        const found = servedFiles(load()).get(relative);
        if (!found) {
          // As khe.ee's server: an address with no page of its own, or a missing file, is not found.
          const missing = /^assets\//.test(relative) || (/^[a-z0-9-]+\/?$/.test(relative) && !pagesOf(load()).some((page) => page.path === `${relative.replace(/\/$/, '')}/`));
          if (build === 'family' || !missing) return next();
          response.statusCode = 404;
          return response.end();
        }
        response.setHeader('Content-Type', found.type);
        response.end(found.body);
      });
    },
  };
}
