import { execFileSync } from 'node:child_process';
import type { BuildName } from '../src/content.ts';

/** The family build's e2e server; the public one is Playwright's base URL. */
export const FAMILY_PORT = 4242;
export const FAMILY_URL = `http://127.0.0.1:${String(FAMILY_PORT)}`;

/** The family build that opens on the path has a server of its own. */
export const PATH_PORT = 4243;
export const PATH_URL = `http://127.0.0.1:${String(PATH_PORT)}`;

/** The family build's content in the e2e runs: the demo with `e2e/compose.json`. */
export const FAMILY_CONTENT = 'output/e2e/family-content';
/** The same with `e2e/path.json` and its pictures, plain shapes. */
export const PATH_CONTENT = 'output/e2e/path-content';

/** What the e2e servers serve: the two builds, and the family build with a path. */
export type E2eBuild = BuildName | 'path';
export const E2E_OUT: Readonly<Record<E2eBuild, string>> = { public: 'output/e2e/public', family: 'output/e2e/family', path: 'output/e2e/path' };

/** A build of `content` into the directory the e2e server of that build serves. */
export function buildE2e(content: string, build: E2eBuild = 'public'): void {
  // Vite through node: npx is a `.cmd` shim on Windows, which cannot be spawned without a shell.
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], {
    env: { ...process.env, STORIES_BUILD: build === 'public' ? 'public' : 'family', STORIES_CONTENT: content, STORIES_OUT: E2E_OUT[build] },
    stdio: 'inherit',
  });
}
