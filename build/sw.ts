import { fileURLToPath } from 'node:url';
import { build as viteBuild, type Plugin } from 'vite';

const SOURCE = fileURLToPath(new URL('../src/sw.ts', import.meta.url));

/** Writes `sw.js` beside the build from `src/sw.ts`, without what it knows of its build, which build/place.ts
 *  puts before it with the stories. */
export function serviceWorkerPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'stories-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle(error) {
      if (error) return;
      await viteBuild({
        configFile: false,
        logLevel: 'warn',
        define: {
          // workbox keeps its development messages behind this.
          'process.env.NODE_ENV': JSON.stringify('production'),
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
