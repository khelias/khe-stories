// The content contract (docs/content.md): what a content directory holds and the checks
// build/place.ts runs on it before anything is written. Shared by the build (Node) and the tests.

export const ROUTE = /^[a-z0-9-]+$/;
export const SHA256 = /^[0-9a-f]{64}$/;
/** A story picture's file name under `<content>/art/`. */
const ART_FILE = /^[a-z0-9-]+\.(svg|webp)$/;
/** The largest SVG picture the build ships, in bytes. */
export const ART_MAX_BYTES = 200 * 1024;
/** The largest raster picture, a child's story's (estate ADR-037), in bytes. */
export const WEBP_MAX_BYTES = 400 * 1024;
/** The sizes a raster picture may have: the SVG frame, once or twice over. */
const WEBP_SIZES = ['600x800', '1200x1600'];
/** The largest film still or making-of picture, in bytes, and its size. */
export const WIDE_MAX_BYTES = 200 * 1024;
const WIDE_SIZES = ['1280x720'];
/** The largest share picture, in bytes, which every messenger still takes, and its size. */
const SHARE_MAX_BYTES = 300 * 1024;
const SHARE_SIZE = '1200x630';
/** A raster picture's file name: under `<content>/path/`, `stills/` or `making/`. */
const WEBP_FILE = /^[a-z0-9-]+\.webp$/;
/** The longest side of a path picture, in pixels: a sheet of the walker's steps. */
const PATH_MAX_SIDE = 4096;
/** A YouTube video's id. */
const FILM = /^[A-Za-z0-9_-]{11}$/;
/** A name a child's story is credited to, as the shelf shows it. */
const AUTHOR_MAX = 40;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface CatalogEntry {
  /** The story's name in its address, never changed once published. */
  readonly route: string;
  readonly title: string;
  /** `YYYY-MM-DD`, or `YYYY-<season>` when only the season is known. */
  readonly told: string;
  /** The day it was published, or null for a story only the family build holds. */
  readonly published: string | null;
  /** The picture's file under `<content>/art/`, or null to draw the app's fallback scene. */
  readonly art: string | null;
  /** Seconds of audio, null for a story read as text only. */
  readonly duration: number | null;
  /** The sha256 of the story's m4a, null for a story read as text only. */
  readonly audio: string | null;
  /** Who made the story, for one on the children's shelf; null for the family's own. */
  readonly author: string | null;
  /** The YouTube id of the story's film, null for a story without one. */
  readonly film: string | null;
  /** A frame of the film under `<content>/stills/`, null without one; only a story with a film has it. */
  readonly still: string | null;
  /** Never started by the sleep counter: this story plays only when someone picks it. */
  readonly alone: boolean;
  /** `higgs` for a story read by Higgs Audio, whose licence wants its name beside the story; null for the reader's own XTTS. */
  readonly voice: 'higgs' | null;
}

export interface Catalog {
  readonly stories: readonly CatalogEntry[];
}

export interface Paragraph {
  readonly text: string;
  /** Seconds into the audio; null in a story read as text only. */
  readonly start: number | null;
}

export interface Story {
  readonly title: string;
  readonly paragraphs: readonly Paragraph[];
}

/** A story as the page has it: its catalog entry and where its files are. */
export interface BuiltStory extends CatalogEntry {
  /** The URL of the story's JSON. */
  readonly data: string;
  /** The URL of the story's picture, or null for the fallback scene. */
  readonly picture: string | null;
  /** The URL of the film's still, or null. */
  readonly stillPicture: string | null;
}

/** What the page's `stories-content` block holds. */
export interface PageContent {
  readonly stories: readonly BuiltStory[];
  /** What the compose view offers; null without `compose.json`, which only the family build reads. */
  readonly compose: Compose | null;
  readonly path: StoryPath;
  /** How a film is made; null without `making.json`, and then nothing links to it. */
  readonly making: Making | null;
}

export class ContentError extends Error {
  override name = 'ContentError';
}

type Json = Record<string, unknown>;

function object(value: unknown, where: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ContentError(`${where} is not an object`);
  return value as Json;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new ContentError(`${where} is not a non-empty string`);
  return value;
}

function seconds(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new ContentError(`${where} is not a number of seconds`);
  return value;
}

function entry(value: unknown, index: number): CatalogEntry {
  const where = `catalog.stories[${String(index)}]`;
  const raw = object(value, where);
  const route = text(raw.route, `${where}.route`);
  if (!ROUTE.test(route)) throw new ContentError(`${where}.route "${route}" is not ${String(ROUTE)}`);
  const told = text(raw.told, `${where}.told`);
  if (!/^\d{4}-(\d{2}-\d{2}|spring|summer|autumn|winter)$/.test(told)) throw new ContentError(`${where}.told "${told}" is not a date or a season`);
  const published = raw.published ?? null;
  if (published !== null && (typeof published !== 'string' || !DATE.test(published))) {
    throw new ContentError(`${where}.published is neither null nor YYYY-MM-DD`);
  }
  const audio = raw.audio ?? null;
  if (audio !== null && (typeof audio !== 'string' || !SHA256.test(audio))) throw new ContentError(`${where}.audio is neither null nor a sha256`);
  const art = raw.art ?? null;
  if (art !== null && (typeof art !== 'string' || !ART_FILE.test(art))) throw new ContentError(`${where}.art is neither null nor a file name matching ${String(ART_FILE)}`);
  const duration = raw.duration === null || raw.duration === undefined ? null : seconds(raw.duration, `${where}.duration`);
  if ((audio === null) !== (duration === null)) throw new ContentError(`${where} has audio without a duration or a duration without audio`);
  const author = raw.author === null || raw.author === undefined ? null : text(raw.author, `${where}.author`);
  if (author !== null && (author.length > AUTHOR_MAX || author !== author.trim() || /\p{Cc}/u.test(author))) {
    throw new ContentError(`${where}.author is not a plain name of at most ${String(AUTHOR_MAX)} characters`);
  }
  const film = raw.film ?? null;
  if (film !== null && (typeof film !== 'string' || !FILM.test(film))) throw new ContentError(`${where}.film is neither null nor a YouTube video's id`);
  const still = raw.still ?? null;
  if (still !== null && (typeof still !== 'string' || !WEBP_FILE.test(still))) throw new ContentError(`${where}.still is neither null nor a file name matching ${String(WEBP_FILE)}`);
  if (still !== null && film === null) throw new ContentError(`${where} has a still without a film`);
  const alone = raw.alone ?? false;
  if (typeof alone !== 'boolean') throw new ContentError(`${where}.alone is neither true nor false`);
  const voice = raw.voice ?? null;
  if (voice !== null && voice !== 'higgs') throw new ContentError(`${where}.voice is neither null nor "higgs"`);
  return {
    route,
    title: text(raw.title, `${where}.title`),
    told,
    published,
    art,
    duration,
    audio,
    author,
    film,
    still,
    alone,
    voice,
  };
}

/** The catalog, checked: routes valid and unique, each field of the contract's type. */
export function parseCatalog(value: unknown): Catalog {
  const raw = object(value, 'catalog');
  if (!Array.isArray(raw.stories)) throw new ContentError('catalog.stories is not a list');
  const stories = raw.stories.map(entry);
  const seen = new Set<string>();
  for (const { route } of stories) {
    if (seen.has(route)) throw new ContentError(`catalog has the route "${route}" twice`);
    seen.add(route);
  }
  return { stories };
}

/** A story file, checked against its catalog entry: same title, paragraphs present, and
 *  start times exactly when the entry has audio, rising and inside its duration. */
export function parseStory(value: unknown, of: CatalogEntry): Story {
  const where = `stories/${of.route}.json`;
  const raw = object(value, where);
  const title = text(raw.title, `${where}.title`);
  if (title !== of.title) throw new ContentError(`${where}.title "${title}" is not the catalog's "${of.title}"`);
  if (!Array.isArray(raw.paragraphs) || !raw.paragraphs.length) throw new ContentError(`${where} has no paragraphs`);
  let last = -1;
  const paragraphs = raw.paragraphs.map((value, index): Paragraph => {
    const at = `${where}.paragraphs[${String(index)}]`;
    const paragraph = object(value, at);
    const words = text(paragraph.text, `${at}.text`);
    if (of.duration === null) {
      if (paragraph.start !== undefined && paragraph.start !== null) throw new ContentError(`${at} has a start but the story has no audio`);
      return { text: words, start: null };
    }
    const start = seconds(paragraph.start, `${at}.start`);
    if (start <= last || start > of.duration) throw new ContentError(`${at}.start ${String(start)} is not after the one before and within the audio`);
    last = start;
    return { text: words, start };
  });
  return { title, paragraphs };
}

export type BuildName = 'public' | 'family';

/** One choice in the compose view: an id the request carries and the name it shows. */
export interface ComposeChoice {
  readonly id: string;
  readonly name: string;
}

/** What a child picks from when she asks for a story: who is in it, where, and what kind. */
export interface Compose {
  readonly cast: readonly ComposeChoice[];
  readonly places: readonly ComposeChoice[];
  readonly kinds: readonly ComposeChoice[];
}

function choices(value: unknown, where: string): ComposeChoice[] {
  if (!Array.isArray(value) || !value.length) throw new ContentError(`${where} is not a non-empty list`);
  const seen = new Set<string>();
  return value.map((item, index) => {
    const at = `${where}[${String(index)}]`;
    const raw = object(item, at);
    const id = text(raw.id, `${at}.id`);
    if (!ROUTE.test(id)) throw new ContentError(`${at}.id "${id}" is not ${String(ROUTE)}`);
    if (seen.has(id)) throw new ContentError(`${where} has the id "${id}" twice`);
    seen.add(id);
    return { id, name: text(raw.name, `${at}.name`) };
  });
}

/** `compose.json`, checked: the family build's only, since its names are the family's. */
export function parseCompose(value: unknown): Compose {
  const raw = object(value, 'compose');
  return { cast: choices(raw.cast, 'compose.cast'), places: choices(raw.places, 'compose.places'), kinds: choices(raw.kinds, 'compose.kinds') };
}

/** A part of a picture, each side a share of the view's height, from the picture's top left. */
export interface PathArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** One stretch of the path: its picture and what the app needs to know of it. */
export interface PathPlace {
  readonly picture: string;
  /** How far below the view's top the path runs, at even steps from the place's left edge to its right. */
  readonly ground: readonly number[];
  /** Where the walker stops, from the place's middle. */
  readonly stand: number;
  /** Where the moon rests here, its middle from the place's middle and from the view's top; null leaves it in the sky. */
  readonly moon: { readonly x: number; readonly y: number } | null;
}

/** A row of the walker's pictures, side by side in one file. */
export interface PathFrames {
  readonly picture: string;
  readonly frames: number;
}

export type PathPhase = 'full' | 'new' | 'waxing' | 'waning';

/** The path (docs/content.md): lengths are shares of the view's height, pictures file names, or addresses once built. */
export interface StoryPath {
  /** From one place's middle to the next one's. */
  readonly step: number;
  /** How far a place's picture lies over the one before; its left edge fades in over that. */
  readonly overlap: number;
  readonly places: Readonly<Record<string, PathPlace>>;
  /** A place for a story without its own, whose picture hangs in `frame`. */
  readonly plain: PathPlace & { readonly frame: PathArea };
  /** The path's end, where a new story waits on the stage behind the curtain. */
  readonly theatre: PathPlace & { readonly stage: PathArea };
  /** Before the first place and after the last. */
  readonly wood: PathPlace;
  /** Repeating strips, the farthest first; one faster than the path (1) passes in front of it. */
  readonly strips: readonly { readonly picture: string; readonly width: number; readonly speed: number }[];
  /** Half of the curtain, the right one. */
  readonly curtain: string;
  readonly moon: { readonly picture: string; readonly size: number; readonly says: Readonly<Record<PathPhase, string>> | null };
  readonly walker: { readonly size: number; readonly foot: number; readonly stride: number; readonly walk: PathFrames; readonly rest: PathFrames };
}

function share(value: unknown, where: string, least = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < least || value > 4) throw new ContentError(`${where} is not a number from ${String(least)} to 4`);
  return value;
}

function webpFile(value: unknown, where: string): string {
  const name = text(value, where);
  if (!WEBP_FILE.test(name)) throw new ContentError(`${where} "${name}" is not ${String(WEBP_FILE)}`);
  return name;
}

function area(value: unknown, where: string): PathArea {
  const raw = object(value, where);
  const side = (name: string) => share(raw[name], `${where}.${name}`);
  return { left: side('left'), top: side('top'), width: side('width'), height: side('height') };
}

function pathPlace(value: unknown, where: string): PathPlace {
  const raw = object(value, where);
  if (!Array.isArray(raw.ground) || raw.ground.length < 2) throw new ContentError(`${where}.ground is not a list of two or more heights`);
  const ground = raw.ground.map((height, index) => share(height, `${where}.ground[${String(index)}]`));
  let moon: PathPlace['moon'] = null;
  if (raw.moon !== undefined) {
    const at = object(raw.moon, `${where}.moon`);
    moon = { x: share(at.x, `${where}.moon.x`, -4), y: share(at.y, `${where}.moon.y`) };
  }
  return { picture: webpFile(raw.picture, `${where}.picture`), ground, stand: share(raw.stand, `${where}.stand`, -4), moon };
}

function pathFrames(value: unknown, where: string): PathFrames {
  const raw = object(value, where);
  if (typeof raw.frames !== 'number' || !Number.isInteger(raw.frames) || raw.frames < 1 || raw.frames > 24) throw new ContentError(`${where}.frames is not a whole number from 1 to 24`);
  return { picture: webpFile(raw.picture, `${where}.picture`), frames: raw.frames };
}

/** `path.json`, checked. */
export function parsePath(value: unknown): StoryPath {
  const raw = object(value, 'path');
  const places = Object.entries(object(raw.places, 'path.places')).map(([route, place]): [string, PathPlace] => {
    if (!ROUTE.test(route)) throw new ContentError(`path.places has "${route}", which is not ${String(ROUTE)}`);
    return [route, pathPlace(place, `path.places.${route}`)];
  });
  if (!Array.isArray(raw.strips)) throw new ContentError('path.strips is not a list');
  const strips = raw.strips.map((value, index) => {
    const where = `path.strips[${String(index)}]`;
    const strip = object(value, where);
    return { picture: webpFile(strip.picture, `${where}.picture`), width: share(strip.width, `${where}.width`, 0.1), speed: share(strip.speed, `${where}.speed`) };
  });
  const moon = object(raw.moon, 'path.moon');
  const says = moon.says === undefined ? null : object(moon.says, 'path.moon.says');
  const walker = object(raw.walker, 'path.walker');
  return {
    step: share(raw.step, 'path.step', 0.1),
    overlap: share(raw.overlap, 'path.overlap'),
    places: Object.fromEntries(places),
    plain: { ...pathPlace(raw.plain, 'path.plain'), frame: area(object(raw.plain, 'path.plain').frame, 'path.plain.frame') },
    theatre: { ...pathPlace(raw.theatre, 'path.theatre'), stage: area(object(raw.theatre, 'path.theatre').stage, 'path.theatre.stage') },
    wood: pathPlace(raw.wood, 'path.wood'),
    strips,
    curtain: webpFile(raw.curtain, 'path.curtain'),
    moon: {
      picture: webpFile(moon.picture, 'path.moon.picture'),
      size: share(moon.size, 'path.moon.size'),
      says: says && { full: text(says.full, 'path.moon.says.full'), new: text(says.new, 'path.moon.says.new'), waxing: text(says.waxing, 'path.moon.says.waxing'), waning: text(says.waning, 'path.moon.says.waning') },
    },
    walker: {
      size: share(walker.size, 'path.walker.size'),
      foot: share(walker.foot, 'path.walker.foot'),
      stride: share(walker.stride, 'path.walker.stride', 0.01),
      walk: pathFrames(walker.walk, 'path.walker.walk'),
      rest: pathFrames(walker.rest, 'path.walker.rest'),
    },
  };
}

/** The path as one build ships it: places only for the stories it holds, and each picture's
 *  file name changed to what `address` gives for it. */
export function buildPath(path: StoryPath, routes: ReadonlySet<string>, address: (file: string) => string): StoryPath {
  const at = <T extends { readonly picture: string }>(part: T): T => ({ ...part, picture: address(part.picture) });
  return {
    ...path,
    places: Object.fromEntries(Object.entries(path.places).filter(([route]) => routes.has(route)).map(([route, place]) => [route, at(place)])),
    plain: at(path.plain),
    theatre: at(path.theatre),
    wood: at(path.wood),
    strips: path.strips.map(at),
    curtain: address(path.curtain),
    moon: at(path.moon),
    walker: { ...path.walker, walk: at(path.walker.walk), rest: at(path.walker.rest) },
  };
}

/** Words in both languages. */
export interface Words {
  readonly et: string;
  readonly en: string;
}

export interface MakingPicture {
  /** The file under `<content>/making/`, or its address once built. */
  readonly picture: string;
  readonly alt: Words;
  readonly caption: Words | null;
}

/** One part of the page on how a film is made; what it does not have is null or empty. */
export interface MakingSection {
  readonly heading: Words | null;
  readonly paragraphs: readonly Words[];
  readonly pictures: readonly MakingPicture[];
  readonly rows: readonly { readonly name: Words; readonly text: Words }[];
  readonly link: { readonly href: string; readonly text: Words } | null;
}

/** The page on how a story becomes a film (docs/content.md). */
export interface Making {
  readonly sections: readonly MakingSection[];
}

function words(value: unknown, where: string): Words {
  const raw = object(value, where);
  return { et: text(raw.et, `${where}.et`), en: text(raw.en, `${where}.en`) };
}

function optionalList<T>(value: unknown, where: string, read: (item: unknown, where: string) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new ContentError(`${where} is not a list`);
  return value.map((item, index) => read(item, `${where}[${String(index)}]`));
}

/** `making.json`, checked. */
export function parseMaking(value: unknown): Making {
  const raw = object(value, 'making');
  const sections = optionalList(raw.sections, 'making.sections', (item, where): MakingSection => {
    const section = object(item, where);
    const link = section.link === undefined ? null : object(section.link, `${where}.link`);
    const href = link && text(link.href, `${where}.link.href`);
    if (href !== null && !href.startsWith('https://')) throw new ContentError(`${where}.link.href "${href}" is not an https address`);
    const read = {
      heading: section.heading === undefined ? null : words(section.heading, `${where}.heading`),
      paragraphs: optionalList(section.paragraphs, `${where}.paragraphs`, words),
      pictures: optionalList(section.pictures, `${where}.pictures`, (picture, at) => {
        const each = object(picture, at);
        return { picture: webpFile(each.picture, `${at}.picture`), alt: words(each.alt, `${at}.alt`), caption: each.caption === undefined ? null : words(each.caption, `${at}.caption`) };
      }),
      rows: optionalList(section.rows, `${where}.rows`, (row, at) => {
        const each = object(row, at);
        return { name: words(each.name, `${at}.name`), text: words(each.text, `${at}.text`) };
      }),
      link: link && href !== null ? { href, text: words(link.text, `${where}.link.text`) } : null,
    };
    if (!read.paragraphs.length && !read.pictures.length && !read.rows.length && !read.link) throw new ContentError(`${where} is empty`);
    return read;
  });
  if (!sections.length) throw new ContentError('making.sections is not a non-empty list');
  return { sections };
}

/** The making-of page with each picture's file name changed to what `address` gives for it. */
export const buildMaking = ({ sections }: Making, address: (file: string) => string): Making => ({
  sections: sections.map((section) => ({ ...section, pictures: section.pictures.map((each) => ({ ...each, picture: address(each.picture) })) })),
});

/** The stories a build holds: the public one only those marked published. */
export function storiesFor(build: BuildName, catalog: Catalog): readonly CatalogEntry[] {
  return build === 'public' ? catalog.stories.filter((story) => story.published !== null) : catalog.stories;
}

/** In the order they were told; stories of one day, or told in a season, keep the catalog's order. */
export function byTold<T extends { readonly told: string }>(stories: readonly T[]): T[] {
  const day = ({ told }: T) => told.replace('spring', '03').replace('summer', '06').replace('autumn', '09').replace('winter', '12');
  return [...stories].sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : 0));
}

// The picture check (docs/content.md, estate ADR-031 point 13). The files are served from the app's
// own origin, where an SVG opened by itself is a page, so this is an allowlist over a strict
// tokenizer: anything it does not recognise fails, rather than a ban list that a construct
// it has not heard of slips past.
const ART_ELEMENTS = new Set([
  'svg', 'defs', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'filter', 'feGaussianBlur',
]);
const ART_ATTRIBUTES = new Set([
  'id', 'width', 'height', 'viewBox', 'preserveAspectRatio', 'transform',
  'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'fr', 'points', 'pathLength',
  'fill', 'fill-opacity', 'fill-rule', 'opacity', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
  'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'spreadMethod',
  'clip-path', 'clip-rule', 'clipPathUnits', 'filter', 'filterUnits', 'primitiveUnits',
  'stdDeviation', 'in', 'result', 'edgeMode',
]);
const SVG_NS = 'http://www.w3.org/2000/svg';
const ART_VIEWBOX = '0 0 600 800';
// After the name: attributes, each `name="value"` with no markup, quote or ampersand in it.
// Whitespace is XML's four characters only: \s would also take Unicode spaces a browser
// rejects, and the check must read the file as the browser does.
const TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)((?:[ \t\r\n]+[A-Za-z][A-Za-z0-9-]*="[^"<>&]*")*)[ \t\r\n]*(\/?)>/y;
const ATTRIBUTE = /([A-Za-z][A-Za-z0-9-]*)="([^"]*)"/g;
// Numbers, colours, keywords and lists of them; parentheses only in a transform or a url().
const PLAIN_VALUE = /^[A-Za-z0-9#.,% \t\r\n-]*$/;
// One separator run between functions, never two quantifiers over the same spaces, so a bad
// value fails in linear time rather than backtracking through every split of its spaces.
const TRANSFORM_VALUE = /^[ \t\r\n]*(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9eE., \t\r\n-]*\)[ \t\r\n,]*)+$/;
const URL_VALUE = /^url\(#([A-Za-z][A-Za-z0-9_-]*)\)$/;
const ID_VALUE = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** Checks a story picture against the contract and throws a ContentError naming the first
 *  problem: size, one `<svg>` root with the contract's viewBox, only allowlisted elements and
 *  attributes, no text, comments, DOCTYPE, entities or processing instructions, and `url(#id)`
 *  to an id in the same file as the only reference. */
export function checkArt(svg: string, where: string): void {
  const fail = (problem: string): never => { throw new ContentError(`${where}: ${problem}`); };
  if (new TextEncoder().encode(svg).byteLength > ART_MAX_BYTES) fail(`over ${String(ART_MAX_BYTES)} bytes`);
  const stack: string[] = [];
  const ids = new Set<string>();
  const references: string[] = [];
  let roots = 0;
  let at = 0;
  while (at < svg.length) {
    const next = svg.indexOf('<', at);
    const between = svg.slice(at, next === -1 ? svg.length : next);
    if (/[^ \t\r\n]/.test(between)) fail(`text outside a tag at offset ${String(at)}`);
    if (next === -1) break;
    TAG.lastIndex = next;
    const tag = TAG.exec(svg);
    if (!tag) fail(`markup that is not a plain tag at offset ${String(next)} (a comment, DOCTYPE, CDATA or processing instruction?)`);
    const [whole, closing, name = '', attributes = '', selfClosing] = tag ?? [];
    at = next + (whole?.length ?? 1);
    if (!ART_ELEMENTS.has(name)) fail(`the element <${name}> is not allowed`);
    if (closing) {
      if (attributes.trim() || selfClosing) fail(`a malformed closing tag </${name}>`);
      if (stack.pop() !== name) fail(`</${name}> does not close the open element`);
      continue;
    }
    if (stack.length === 0) {
      roots += 1;
      if (roots > 1 || name !== 'svg') fail('the file is not one <svg> root');
    } else if (name === 'svg') {
      fail('a nested <svg>');
    }
    const seen = new Set<string>();
    let viewBox: string | null = null;
    for (const [, attribute = '', value = ''] of attributes.matchAll(ATTRIBUTE)) {
      if (seen.has(attribute)) fail(`<${name}> has ${attribute} twice`);
      seen.add(attribute);
      if (attribute === 'viewBox') viewBox = value;
      if (attribute === 'xmlns') {
        if (name !== 'svg' || stack.length || value !== SVG_NS) fail('xmlns other than the SVG namespace on the root');
        continue;
      }
      if (!ART_ATTRIBUTES.has(attribute)) fail(`the attribute ${attribute} on <${name}> is not allowed`);
      if (attribute === 'id') {
        if (!ID_VALUE.test(value)) fail(`the id "${value}" is not ${String(ID_VALUE)}`);
        if (ids.has(value)) fail(`the id "${value}" is given twice`);
        ids.add(value);
        continue;
      }
      const url = URL_VALUE.exec(value);
      if (url) {
        references.push(url[1] ?? '');
        continue;
      }
      const transform = attribute === 'transform' || attribute === 'gradientTransform';
      if (!(PLAIN_VALUE.test(value) || (transform && TRANSFORM_VALUE.test(value)))) fail(`${attribute}="${value}" on <${name}> is not a plain value`);
    }
    if (name === 'svg' && viewBox !== ART_VIEWBOX) fail(`the root's viewBox is not "${ART_VIEWBOX}"`);
    if (name === 'svg' && !seen.has('xmlns')) fail('the root has no xmlns, so no browser draws it');
    if (!selfClosing) stack.push(name);
  }
  if (roots !== 1) fail('the file is not one <svg> root');
  if (stack.length) fail(`<${stack.join('> <')}> is not closed`);
  for (const id of references) if (!ids.has(id)) fail(`url(#${id}) names no id in the file`);
}

type Fail = (problem: string) => never;

/** The chunks of a RIFF WEBP file, in order, each with where its bytes start. */
function webpChunks(bytes: Uint8Array, view: DataView, fail: Fail): { name: string; at: number; size: number }[] {
  if (bytes.byteLength > WEBP_MAX_BYTES) fail(`over ${String(WEBP_MAX_BYTES)} bytes`);
  const ascii = (from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));
  if (bytes.byteLength < 30 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') fail('not a WEBP file');
  if (view.getUint32(4, true) + 8 !== bytes.byteLength) fail('the RIFF size is not the file\'s');
  const chunks: { name: string; at: number; size: number }[] = [];
  for (let at = 12; at < bytes.byteLength;) {
    if (at + 8 > bytes.byteLength) fail('a chunk without its header');
    const size = view.getUint32(at + 4, true);
    chunks.push({ name: ascii(at, 4), at: at + 8, size });
    at += 8 + size + (size % 2);
    if (at > bytes.byteLength) fail('a chunk that ends after the file');
  }
  return chunks;
}

/** The size of a VP8 or VP8L image, from its own header: only the bytes the browser reads to decode it. */
function webpSize(bytes: Uint8Array, view: DataView, { name, at, size }: { name: string; at: number; size: number }, fail: Fail): [number, number] {
  if (size < 10) fail(`a ${name} chunk without its header`);
  if (name === 'VP8 ') {
    if (((bytes[at] ?? 1) & 1) !== 0 || bytes[at + 3] !== 0x9d || bytes[at + 4] !== 0x01 || bytes[at + 5] !== 0x2a) fail('a VP8 image that is not one key frame with its start code');
    return [view.getUint16(at + 6, true) & 0x3fff, view.getUint16(at + 8, true) & 0x3fff];
  }
  if (name !== 'VP8L') fail(`the chunk "${name}" is not VP8 or VP8L`);
  if (bytes[at] !== 0x2f) fail('a VP8L image without its signature');
  const bits = view.getUint32(at + 1, true);
  if (bits >>> 29 !== 0) fail('a VP8L image of an unknown version');
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** One VP8 or VP8L image and nothing else, of one of `sizes`. */
function checkPlainWebp(bytes: Uint8Array, sizes: readonly string[], fail: Fail): void {
  const view = viewOf(bytes);
  const [chunk, ...more] = webpChunks(bytes, view, fail);
  if (!chunk || more.length) return fail(`the ${chunk?.name ?? ''} chunk is not the file's only one`);
  const size = webpSize(bytes, view, chunk, fail).join('x');
  if (!sizes.includes(size)) fail(`${size} is not one of ${sizes.join(', ')}`);
}

const failAt = (where: string): Fail => (problem) => { throw new ContentError(`${where}: ${problem}`); };

/** Checks a story's raster picture and throws a ContentError naming the first problem: size,
 *  and a RIFF WEBP file of exactly one VP8 or VP8L image of one of the contract's sizes. A
 *  file with any other chunk (VP8X with its metadata, animation) fails. */
export function checkWebp(bytes: Uint8Array, where: string): void {
  checkPlainWebp(bytes, WEBP_SIZES, failAt(where));
}

/** Checks a film's still or a making-of picture: as a story's, wide and smaller. */
export function checkWideWebp(bytes: Uint8Array, where: string): void {
  const fail = failAt(where);
  if (bytes.byteLength > WIDE_MAX_BYTES) fail(`over ${String(WIDE_MAX_BYTES)} bytes`);
  checkPlainWebp(bytes, WIDE_SIZES, fail);
}

/** Checks a path picture: as a story's, of any size up to PATH_MAX_SIDE, and it may see
 *  through, which takes the extended form: a VP8X header with the alpha flag alone, then the
 *  alpha and the image, and nothing else. */
export function checkPathWebp(bytes: Uint8Array, where: string): void {
  const fail: Fail = (problem) => { throw new ContentError(`${where}: ${problem}`); };
  const view = viewOf(bytes);
  const chunks = webpChunks(bytes, view, fail);
  const names = chunks.map(({ name }) => name).join(' ');
  if (!['VP8 ', 'VP8L', 'VP8X ALPH VP8 ', 'VP8X VP8L', 'VP8X VP8 '].includes(names)) fail(`the chunks "${names}" are not one image with its alpha`);
  const extended = chunks[0]?.name === 'VP8X' ? chunks[0] : null;
  if (extended && ((bytes[extended.at] ?? 0) & ~0x10) !== 0) fail('a VP8X header with more than the alpha flag');
  const image = chunks[chunks.length - 1];
  if (!image) return fail('no image');
  const [width, height] = webpSize(bytes, view, image, fail);
  if (width > PATH_MAX_SIDE || height > PATH_MAX_SIDE) fail(`${String(width)}x${String(height)} is over ${String(PATH_MAX_SIDE)} on a side`);
  if (extended) {
    const canvas = [4, 7].map((offset) => (view.getUint32(extended.at + offset, true) & 0xffffff) + 1);
    if (canvas[0] !== width || canvas[1] !== height) fail('a VP8X header whose size is not the image\'s');
  }
}

/** Checks a story's share picture, which only messengers and search engines fetch: a JPEG of
 *  one image, 1200 by 630, with nothing beside it but its JFIF header, so no metadata. */
export function checkShareJpeg(bytes: Uint8Array, where: string): void {
  const fail = failAt(where);
  const view = viewOf(bytes);
  const size = bytes.byteLength;
  if (size > SHARE_MAX_BYTES) fail(`over ${String(SHARE_MAX_BYTES)} bytes`);
  if (size < 4 || view.getUint16(0) !== 0xffd8) fail('not a JPEG file');
  let frame = '';
  let at = 2;
  while (at + 4 <= size) {
    if (bytes[at] !== 0xff) fail('a segment without its marker');
    const kind = bytes[at + 1] ?? 0;
    const length = view.getUint16(at + 2);
    if (length < 2 || at + 2 + length > size) fail('a segment that ends after the file');
    if (kind === 0xc0 || kind === 0xc2) {
      if (frame || length < 8) fail('more than one image');
      frame = `${String(view.getUint16(at + 7))}x${String(view.getUint16(at + 5))}`;
    } else if (kind === 0xe0) {
      // JFIF's own header without its thumbnail, once.
      if (at !== 2 || length !== 16 || view.getUint32(at + 4) !== 0x4a464946) fail('a JFIF header with more in it');
    } else if (![0xdb, 0xc4, 0xdd, 0xda].includes(kind)) {
      fail(`the segment ${kind.toString(16)} is not the image's`);
    }
    at += 2 + length;
    // A scan's bytes run to the next marker that is not one of its own.
    if (kind === 0xda) while (at + 1 < size && !(bytes[at] === 0xff && bytes[at + 1] !== 0 && ((bytes[at + 1] ?? 0) & 0xf8) !== 0xd0)) at += 1;
    if (at + 2 === size && view.getUint16(at) === 0xffd9) {
      if (frame !== SHARE_SIZE) fail(`${frame || 'no size'} is not ${SHARE_SIZE}`);
      return;
    }
  }
  fail('it does not end as a JPEG');
}
