// The app's addresses (docs/decisions/004): a page file each, written by build/place.ts. The page,
// the worker, the build and the servers all read them here. The hashes they replaced are in links
// already sent and in old notifications, so they are still read.
import { ROUTE } from './content.ts';

export type View = 'story' | 'compose' | 'library' | 'making' | 'path';

/** A view, and the story where it is one. */
export type Place = { readonly view: 'story'; readonly route: string } | { readonly view: Exclude<View, 'story'>; readonly route: null };

/** The app's own pages, in English words. */
const PAGES = { library: 'all', compose: 'new', making: 'making-of' } as const;
const VIEWS = Object.entries(PAGES) as [keyof typeof PAGES, string][];
const OLD_HASHES: Readonly<Record<string, keyof typeof PAGES>> = { '#koik-jutud': 'library', '#uus-jutt': 'compose', '#kuidas-film': 'making' };

/** Names no story may have: the app's pages, and what the servers keep under the base. */
export const RESERVED: ReadonlySet<string> = new Set([...Object.values(PAGES), 'api', 'assets', 'audio', 'cdn-cgi', 'saved']);

/** A place's path under the base: '' for the front, else with its closing slash. */
export const pathOf = ({ view, route }: Place): string => (view === 'path' ? '' : `${view === 'story' ? route : PAGES[view]}/`);

export const storyPath = (route: string): string => pathOf({ view: 'story', route });
export const viewPath = (view: Exclude<View, 'story'>): string => pathOf({ view, route: null });

const storyAt = (name: string): Place | null => (ROUTE.test(name) && !RESERVED.has(name) ? { view: 'story', route: name } : null);

/** The place at a path under the base, or null for one that cannot be the app's. */
export function placeAt(path: string): Place | null {
  if (path === '' || path === 'index.html') return { view: 'path', route: null };
  const name = path.endsWith('/') ? path.slice(0, -1) : path;
  const page = VIEWS.find(([, word]) => word === name);
  return page ? { view: page[0], route: null } : storyAt(name);
}

/** The place an address had before it had a path of its own. */
export function placeOfHash(hash: string): Place | null {
  const view = OLD_HASHES[hash];
  return view ? { view, route: null } : storyAt(hash.slice(1));
}
