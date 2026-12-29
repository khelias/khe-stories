import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { buildE2e, buildKit, FAMILY_CONTENT, FILM, NEXT_FILM, PUBLIC_CONTENT } from './build.ts';

export default function globalSetup(): void {
  const catalog = JSON.parse(readFileSync('demo/catalog.json', 'utf8')) as { stories: object[] };
  const films = [{ film: FILM, still: 'siil.webp', voice: 'higgs' }, { film: NEXT_FILM }];
  catalog.stories = catalog.stories.map((story, index) => ({ ...story, ...films[index] }));
  for (const content of [PUBLIC_CONTENT, FAMILY_CONTENT]) {
    rmSync(content, { recursive: true, force: true });
    cpSync('demo', content, { recursive: true });
    mkdirSync(`${content}/stills`);
    copyFileSync('demo/making/siil.webp', `${content}/stills/siil.webp`);
    writeFileSync(`${content}/catalog.json`, JSON.stringify(catalog));
  }
  copyFileSync('e2e/compose.json', `${FAMILY_CONTENT}/compose.json`);
  buildKit('public');
  buildKit('family');
  buildE2e(PUBLIC_CONTENT, 'public');
  buildE2e(FAMILY_CONTENT, 'family');
}
