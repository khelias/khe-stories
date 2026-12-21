import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as viteBuild, type Plugin } from 'vite';
import type { Catalog, BuildName } from '../src/content.ts';

const SOURCE = fileURLToPath(new URL('../src/sw.ts', import.meta.url));
const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
// Written for the deploy and crawlers, not the page.
const NOT_PRECACHED = new Set(['sw.js', 'catalog.json', 'robots.txt']);

/** The worker's source and every file it imports, which Vite's bundle of the page does not hold. */
export function workerSources(): string[] {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      if (specifier) visit(resolve(dirname(file), specifier));
    }
  };
  visit(SOURCE);
  return [...seen].sort();
}

/** The version of workbox the worker compiles in, which only the lock file names. */
function workboxVersion(): string {
  const lock = JSON.parse(readFileSync(fileURLToPath(new URL('../package-lock.json', import.meta.url)), 'utf8')) as { packages: Record<string, { version?: string }> };
  const version = lock.packages['node_modules/workbox-range-requests']?.version;
  if (!version) throw new Error('package-lock.json does not name workbox-range-requests');
  return version;
}

/**
 * Writes `sw.js` beside the build: `src/sw.ts` with the shell's file list, the audio the
 * build's catalog holds and a version made from every file's content, so any change to the
 * shell is a new worker with new cache names. The worker's own sources and workbox count: an
 * install under an unchanged cache name that failed would delete the cache the running worker
 * still uses.
 */
export function serviceWorkerPlugin(build: BuildName, base: string): Plugin {
  let precache: string[] = [];
  let audio: string[] = [];
  let version = '';
  let outDir = '';
  return {
    name: 'stories-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const hash = createHash('sha256');
        for (const file of workerSources()) hash.update(readFileSync(file));
        hash.update(workboxVersion());
        const outputs = Object.values(bundle).sort((a, b) => a.fileName.localeCompare(b.fileName));
        for (const output of outputs) {
          const source = output.type === 'chunk' ? output.code : output.source;
          if (output.fileName === 'catalog.json') {
            audio = (JSON.parse(String(source)) as Catalog).stories.map((story) => story.audio).filter((sha): sha is string => sha !== null);
          }
          hash.update(output.fileName);
          hash.update(source);
        }
        // Dotfiles (a stray .DS_Store) are refused by nginx and would fail the install.
        const publicFiles = readdirSync(PUBLIC_DIR).filter((file) => !file.startsWith('.')).sort();
        for (const file of publicFiles) {
          hash.update(file);
          hash.update(readFileSync(`${PUBLIC_DIR}${file}`));
        }
        version = hash.digest('hex').slice(0, 12);
        const shell = outputs.map(({ fileName }) => fileName).filter((name) => !NOT_PRECACHED.has(name) && name !== 'index.html');
        precache = ['', ...shell, ...publicFiles];
      },
    },
    async closeBundle(error) {
      if (error || !version) return;
      await viteBuild({
        configFile: false,
        logLevel: 'warn',
        define: {
          // workbox keeps its development messages behind this.
          'process.env.NODE_ENV': JSON.stringify('production'),
          __SW_VERSION__: JSON.stringify(version),
          __SW_BASE__: JSON.stringify(base),
          __SW_BUILD__: JSON.stringify(build),
          __SW_PRECACHE__: JSON.stringify(precache),
          __SW_AUDIO__: JSON.stringify(audio),
        },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          sourcemap: false,
          minify: true,
          lib: { entry: SOURCE, formats: ['iife'], name: 'unejankuWorker', fileName: () => 'sw.js' },
        },
      });
    },
  };
}
