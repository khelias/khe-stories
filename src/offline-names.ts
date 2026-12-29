// Names and rules the page, the service worker and the servers share.

/** Under the base: an audio file from the network, never handled by the worker. */
export const AUDIO_PREFIX = 'audio/';
/** Under the base: a saved story's audio, answered only by the worker, from the cache. */
export const SAVED_PREFIX = 'saved/';
/** An audio file's name, `<sha256>.m4a`, with the sha captured. */
export const AUDIO_FILE = /^([0-9a-f]{64})\.m4a$/;
/** The compose view's address in the family build, which a failed story's notice opens. */
export const COMPOSE_HASH = '#uus-jutt';
/** The list's address in a build that opens on the path (docs/decisions/003). */
export const LIST_HASH = '#koik-jutud';
/** The address of the page on how a story becomes a film, in a build whose content has it. */
export const MAKING_HASH = '#kuidas-film';

export const audioUrl = (base: string, sha: string) => `${base}${AUDIO_PREFIX}${sha}.m4a`;
export const savedUrl = (base: string, sha: string) => `${base}${SAVED_PREFIX}${sha}.m4a`;

/** The sha of `<prefix><sha256>.m4a`, or null for any other path. */
export function shaUnder(path: string, prefix: string): string | null {
  return path.startsWith(prefix) ? (AUDIO_FILE.exec(path.slice(prefix.length))?.[1] ?? null) : null;
}

const SHELL_PREFIX = 'unejanku-shell-';
/** One cache per build of the shell, so an update replaces it whole. */
export const shellCacheName = (version: string) => `${SHELL_PREFIX}${version}`;
export const isShellCache = (name: string) => name.startsWith(SHELL_PREFIX);
/** Saved audio outlives updates; the worker prunes what a new catalog no longer holds. */
export const audioCacheName = (build: string) => `unejanku-audio-${build}`;

/** Only a plain same-origin answer goes into Cache Storage: no error, no redirect, nothing opaque. */
export const keepable = (response: Response) => response.ok && response.type === 'basic' && !response.redirected;

/** What the worker knows of its build. */
export interface WorkerShell {
  readonly build: string;
  readonly base: string;
  /** Made from every file of the build. */
  readonly version: string;
  /** The files it holds offline, under the base. */
  readonly precache: readonly string[];
  /** The audio its stories have. */
  readonly audio: readonly string[];
}
