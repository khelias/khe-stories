import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { opening } from '../build/pages.ts';
import { RESERVED, pathOf, placeAt, placeOfHash } from '../src/addresses.ts';
import { checkShareJpeg } from '../src/content.ts';

describe('the addresses', () => {
  it('leads from each place to its path and back', () => {
    for (const [view, path] of [['path', ''], ['library', 'all/'], ['making', 'making-of/'], ['compose', 'new/']] as const) {
      expect(pathOf({ view, route: null })).toBe(path);
      expect(placeAt(path)).toEqual({ view, route: null });
    }
    expect(pathOf({ view: 'story', route: 'siil-otsis-und' })).toBe('siil-otsis-und/');
    expect(placeAt('siil-otsis-und/')).toEqual({ view: 'story', route: 'siil-otsis-und' });
  });

  it('takes a path typed without its slash, and the page\'s own file', () => {
    expect(placeAt('siil')).toEqual({ view: 'story', route: 'siil' });
    expect(placeAt('all')).toEqual({ view: 'library', route: null });
    expect(placeAt('index.html')).toEqual({ view: 'path', route: null });
  });

  it('knows nothing deeper, no file and no folder of the server\'s', () => {
    for (const path of ['siil/index.html', 'siil//', '/', 'sw.js', 'Siil/', 'assets/', 'audio', 'saved/', 'api/', 'cdn-cgi/']) expect(placeAt(path), path).toBeNull();
    expect(RESERVED.has('making-of')).toBe(true);
  });

  it('reads the hashes that were addresses before', () => {
    expect(placeOfHash('#koik-jutud')).toEqual({ view: 'library', route: null });
    expect(placeOfHash('#kuidas-film')).toEqual({ view: 'making', route: null });
    expect(placeOfHash('#uus-jutt')).toEqual({ view: 'compose', route: null });
    expect(placeOfHash('#siil-otsis-und')).toEqual({ view: 'story', route: 'siil-otsis-und' });
    for (const hash of ['', '#', '#all', '#Siil', '#a/b']) expect(placeOfHash(hash), hash).toBeNull();
  });
});

describe('what a page says of its story', () => {
  it('is whole sentences', () => {
    expect(opening('Siil läks. Ta magas.')).toBe('Siil läks. Ta magas.');
    const long = `${'Siil otsis und metsa seest. '.repeat(9)}Ja leidis.`;
    expect(opening(long)).toBe('Siil otsis und metsa seest. '.repeat(7).trim());
  });

  it('is cut at a word where the first sentence is long', () => {
    const cut = opening(`${'metsas, '.repeat(40)}lõpp.`);
    expect(cut.length).toBeLessThanOrEqual(200);
    expect(cut).toMatch(/metsas…$/);
  });
});

describe('a share picture', () => {
  const jpeg = readFileSync('demo/share/siil-otsis-und.jpg');

  it('is one plain JPEG of its size', () => {
    expect(() => { checkShareJpeg(jpeg, 'x'); }).not.toThrow();
  });

  it.each([
    ['another size', (bytes: Buffer) => { const at = bytes.indexOf(Buffer.from([0xff, 0xc0])); bytes.writeUInt16BE(600, at + 5); return bytes; }, /1200x600/],
    ['a cut file', (bytes: Buffer) => bytes.subarray(0, -2), /does not end/],
    ['bytes after its end', (bytes: Buffer) => Buffer.concat([bytes, Buffer.from('secret')]), /./],
    ['metadata', (bytes: Buffer) => Buffer.concat([bytes.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 4, 1, 2]), bytes.subarray(2)]), /e1/],
    ['a second header', (bytes: Buffer) => Buffer.concat([bytes.subarray(0, 20), bytes.subarray(2)]), /JFIF/],
    ['a thumbnail', (bytes: Buffer) => Buffer.concat([bytes.subarray(0, 2), Buffer.from([0xff, 0xe0, 0, 8]), Buffer.from('JFXX\0\x10'), bytes.subarray(20)]), /JFIF/],
    ['a comment', (bytes: Buffer) => Buffer.concat([bytes.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, 4, 1, 2]), bytes.subarray(2)]), /fe/],
    ['another format', () => readFileSync('public/icon-512.png'), /not a JPEG/],
    ['nothing', () => Buffer.alloc(0), /not a JPEG/],
    ['too much', (bytes: Buffer) => Buffer.concat([bytes, Buffer.alloc(300_000)]), /over/],
  ])('is refused with %s', (_, spoil, problem) => {
    expect(() => { checkShareJpeg(spoil(Buffer.from(jpeg)), 'x'); }).toThrow(problem);
  });
});
