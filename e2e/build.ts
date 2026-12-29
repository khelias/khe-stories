import { execFileSync } from 'node:child_process';
import { place } from '../build/place.ts';
import type { BuildName } from '../src/content.ts';

/** The family build's e2e server; the public one is Playwright's base URL. */
export const FAMILY_PORT = 4242;
export const FAMILY_URL = `http://127.0.0.1:${String(FAMILY_PORT)}`;

/** The invented film ids of the first two stories in both builds' e2e runs. */
export const FILM = 'demo-film_1';
export const NEXT_FILM = 'demo-film_2';

/** The builds' content in the e2e runs: the demo with a film for its first two stories, a still and the Higgs voice for the first, the family's with `e2e/compose.json` too. */
export const PUBLIC_CONTENT = 'output/e2e/public-content';
export const FAMILY_CONTENT = 'output/e2e/family-content';

export const E2E_OUT: Readonly<Record<BuildName, string>> = { public: 'output/e2e/public', family: 'output/e2e/family' };

const kit = (build: BuildName) => `output/e2e/kit-${build}`;

/** A build without its stories, which `buildE2e` adds. */
export function buildKit(build: BuildName): void {
  // Vite through node: npx is a `.cmd` shim on Windows, which cannot be spawned without a shell.
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], {
    env: { ...process.env, STORIES_BUILD: build, STORIES_OUT: kit(build) },
    stdio: 'inherit',
  });
}

/** The build with the stories of `content`, in the directory the e2e server of that build serves. */
export const buildE2e = (content: string, build: BuildName = 'public'): void => { place(kit(build), content, E2E_OUT[build]); };
