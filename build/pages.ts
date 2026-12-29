// A page file for each of the app's addresses (docs/decisions/004), made from the one page: the
// same app, with a head of its own, which is what a chat and a search engine read. Node alone
// runs this (build/place.ts), so it needs no npm package.
import { storyPath, viewPath } from '../src/addresses.ts';
import { BUILDS, ORIGIN } from '../src/builds.ts';
import type { BuildName } from '../src/content.ts';
import { COPY } from '../src/copy.ts';
import type { Content } from './content.ts';

const DESCRIPTION_MAX = 200;

const escapeAttribute = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export interface PageHead {
  /** Under the base, with its closing slash. */
  readonly path: string;
  readonly title: string;
  /** Null keeps the app's own. */
  readonly description: string | null;
  /** The share picture under the base; null keeps the app's own. */
  readonly picture: string | null;
}

/** The start of a text: whole sentences up to a length, or the first one cut at a word. */
export function opening(text: string): string {
  if (text.length <= DESCRIPTION_MAX) return text;
  const start = text.slice(0, DESCRIPTION_MAX + 1);
  const end = [...start.matchAll(/[.!?][“"]?(?=\s)/g)].at(-1);
  return end ? start.slice(0, end.index + end[0].length) : `${start.slice(0, start.lastIndexOf(' ')).replace(/[,;:\s]+$/, '')}…`;
}

/** The pages beside the front, for what the build holds. */
export function pagesOf({ stories, compose, making }: Content): PageHead[] {
  const { et } = COPY;
  const page = (view: Parameters<typeof viewPath>[0], title: string): PageHead => ({ path: viewPath(view), title, description: null, picture: null });
  return [
    page('library', et.pathList),
    ...(making ? [page('making', et.making)] : []),
    ...(compose ? [page('compose', et.composeTitle)] : []),
    ...stories.map(({ entry, story, share }) => ({
      path: storyPath(entry.route),
      title: entry.title,
      description: opening(story.paragraphs[0]?.text ?? ''),
      picture: share?.file ?? null,
    })),
  ];
}

/** Sets the content of a tag the page must have, whichever attribute names it. */
function set(html: string, tag: RegExp, value: string): string {
  if (!tag.test(html)) throw new Error(`the page has no ${String(tag)}`);
  return html.replace(tag, (_, before: string, after: string) => before + escapeAttribute(value) + after);
}
const meta = (name: string) => new RegExp(`(<meta (?:name|property)="${name}" content=")[^"]*(")`);

/** The page at `head`'s address. */
export function pageAt(html: string, build: BuildName, head: PageHead): string {
  const { base, frame } = BUILDS[build];
  let page = set(html, /(<title>)[^<]*(<\/title>)/, `${head.title} - ${COPY.et.title}`);
  if (head.description !== null) page = set(page, meta('description'), head.description);
  if (!frame) return page;
  const address = `${ORIGIN}${base}${head.path}`;
  page = set(page, /(<link rel="canonical" href=")[^"]*(")/, address);
  for (const [language, query] of [['et', '?lang=et'], ['en', '?lang=en'], ['x-default', '']] as const) {
    page = set(page, new RegExp(`(<link rel="alternate" hreflang="${language}" href=")[^"]*(")`), address + query);
  }
  page = set(page, meta('og:url'), address);
  for (const name of ['og:title', 'twitter:title']) page = set(page, meta(name), head.title);
  if (head.description !== null) for (const name of ['og:description', 'twitter:description']) page = set(page, meta(name), head.description);
  if (head.picture !== null) for (const name of ['og:image', 'twitter:image']) page = set(page, meta(name), `${ORIGIN}${base}${head.picture}`);
  return page;
}

/** What a search engine may list, beside khe.ee's own sitemap, which names only the front. */
export function sitemap(build: BuildName, pages: readonly PageHead[]): string {
  const urls = pages.map(({ path }) => `  <url><loc>${ORIGIN}${BUILDS[build].base}${path}</loc></url>\n`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('')}</urlset>\n`;
}
