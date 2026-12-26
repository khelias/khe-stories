import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromePlugin } from './build/chrome.ts';
import { contentPlugin } from './build/content.ts';
import { serviceWorkerPlugin } from './build/sw.ts';
import { BUILDS, buildName } from './src/builds.ts';

// STORIES_BUILD picks the build: `public` for khe.ee/stories/, `family` for stories.khe.ee.
// `vite build` writes it without its stories into output/kit/<build> (STORIES_OUT overrides that), and
// build/place.ts adds a content directory's. The dev server shows the demo stories.
const build = buildName(process.env.STORIES_BUILD);
const { base } = BUILDS[build];
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./src'),
  base,
  publicDir: here('./public'),
  plugins: [chromePlugin(build), contentPlugin(build, base, here('./demo')), serviceWorkerPlugin()],
  build: {
    outDir: resolve(process.env.STORIES_OUT ?? here(`./output/kit/${build}`)),
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,
  },
});
