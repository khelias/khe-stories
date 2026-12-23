import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { buildE2e, FAMILY_CONTENT, FILM } from './build.ts';

export default function globalSetup(): void {
  buildE2e('demo', 'public');
  // The family build's content: the demo stories, the compose view's invented choices and a
  // film for the first story, which the public build's content must not hold.
  rmSync(FAMILY_CONTENT, { recursive: true, force: true });
  cpSync('demo', FAMILY_CONTENT, { recursive: true });
  copyFileSync('e2e/compose.json', `${FAMILY_CONTENT}/compose.json`);
  const catalog = JSON.parse(readFileSync('demo/catalog.json', 'utf8')) as { stories: object[] };
  catalog.stories = catalog.stories.map((story, index) => (index === 0 ? { ...story, film: FILM } : story));
  writeFileSync(`${FAMILY_CONTENT}/catalog.json`, JSON.stringify(catalog));
  buildE2e(FAMILY_CONTENT, 'family');
}
