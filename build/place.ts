// Adds a content directory's stories (docs/content.md) to a build made without them:
//   node build/place.ts <kit> <content> <out>
// <kit> is what `vite build` writes. Every story and picture is checked, then written as a hashed
// file; the page gets its catalog and the worker its file list. Node runs this file as it is, on its
// own modules and this repo's source alone, so the server that holds the family's stories needs no
// npm package to put them in (estate ADR-001).
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { BUILDS } from '../src/builds.ts';
import type { WorkerShell } from '../src/offline-names.ts';
import { pageAt, pagesOf, sitemap } from './pages.ts';
import { builtFor, fillPage, loadContent, onlinePictures, servedFiles } from './content.ts';

// Written for the deploy and crawlers, not the page.
const NOT_PRECACHED = new Set(['index.html', 'sw.js', 'catalog.json', 'robots.txt', 'sitemap.xml']);

/** Every file under a directory, by its path from there. Dotfiles (a stray .DS_Store) are refused by nginx and would fail the worker's install. */
const filesIn = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
  .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();

export function place(kit: string, contentDir: string, out: string): void {
  const page = readFileSync(join(kit, 'index.html'), 'utf8');
  const build = builtFor(page);
  const { base } = BUILDS[build];
  const content = loadContent(contentDir, build, base);

  if (existsSync(out) && readdirSync(out).length > 0 && !existsSync(join(out, 'sw.js'))) throw new Error(`${out} is not empty and holds no build`);
  rmSync(out, { recursive: true, force: true });
  cpSync(kit, out, { recursive: true });
  for (const [file, { body }] of servedFiles(content)) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), body);
  }
  writeFileSync(join(out, 'catalog.json'), `${JSON.stringify(content.catalog, null, 2)}\n`);
  const filled = fillPage(page, content, base);
  writeFileSync(join(out, 'index.html'), filled);
  const pages = pagesOf(content);
  for (const head of pages) {
    mkdirSync(join(out, head.path), { recursive: true });
    writeFileSync(join(out, head.path, 'index.html'), pageAt(filled, build, head));
  }
  if (BUILDS[build].frame) writeFileSync(join(out, 'sitemap.xml'), sitemap(build, pages));

  // The version is made from every file, the worker's own code too: any change is a new worker with new
  // cache names, since an install under an unchanged name that failed would delete the cache the running
  // worker still uses.
  const files = filesIn(out);
  const hash = createHash('sha256');
  for (const file of files) hash.update(file).update(readFileSync(join(out, file)));
  const online = new Set(onlinePictures(content).map(({ file }) => file));
  const shell: WorkerShell = {
    build,
    base,
    version: hash.digest('hex').slice(0, 12),
    pages: pages.map(({ path }) => path),
    precache: ['', ...files.filter((file) => !NOT_PRECACHED.has(file) && !file.endsWith('/index.html') && !online.has(file))],
    audio: content.catalog.stories.map((story) => story.audio).filter((sha) => sha !== null),
  };
  writeFileSync(join(out, 'sw.js'), `const STORIES_SHELL=${JSON.stringify(shell)};\n${readFileSync(join(kit, 'sw.js'), 'utf8')}`);
}

if (import.meta.main) {
  const [kit, content, out, ...rest] = process.argv.slice(2);
  if (!kit || !content || !out || rest.length > 0) {
    console.error('usage: node build/place.ts <kit> <content> <out>');
    process.exit(2);
  }
  place(kit, content, out);
}
