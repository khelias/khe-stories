import { relative } from 'node:path';
import { expect, it } from 'vitest';
import { workerSources } from '../build/sw.ts';

it("hashes the worker's source and every file it imports into the version", () => {
  const files = workerSources().map((file) => relative(process.cwd(), file).replaceAll('\\', '/'));
  expect(files).toEqual([
    'server/contract.ts',
    'src/content.ts',
    'src/copy.ts',
    'src/notices.ts',
    'src/offline-names.ts',
    'src/sw.ts',
  ]);
});
