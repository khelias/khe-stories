import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ART_MAX_BYTES, checkArt, checkWebp, checkWideWebp, ContentError, parseCatalog, parseCompose, parseMaking, parseStory, storiesFor, WEBP_MAX_BYTES, WIDE_MAX_BYTES, type CatalogEntry } from '../src/content.ts';

const SHA = 'a'.repeat(64);
const entry = (overrides: Partial<CatalogEntry> = {}) => ({
  route: 'siil',
  title: 'Siil',
  told: '2026-01-10',
  published: '2026-11-16',
  art: 'siil.svg',
  duration: 60,
  audio: SHA,
  author: null,
  film: null,
  still: null,
  alone: false,
  voice: null,
  ...overrides,
});

describe('parseCatalog', () => {
  it('reads the demo catalog', () => {
    const catalog = parseCatalog(JSON.parse(readFileSync('demo/catalog.json', 'utf8')));
    expect(catalog.stories.map(({ route }) => route)).toEqual(['siil-otsis-und', 'vaike-vihmapilv', 'ookull-luges-tahti', 'konn-tahtis-lennata']);
    expect(catalog.stories.filter(({ audio }) => audio === null)).toHaveLength(2);
    expect(catalog.stories.filter(({ author }) => author !== null).map(({ art }) => art)).toEqual(['konn-tahtis-lennata.webp']);
    expect(catalog.stories.some(({ duration }) => (duration ?? 0) > 90)).toBe(true);
  });

  it('rejects a route given twice', () => {
    expect(() => parseCatalog({ stories: [entry(), entry({ title: 'Teine' })] })).toThrow(/twice/);
  });

  it.each(['Siil', 'siil_2', 'siil/x', '', 'õun'])('rejects the route %j', (route) => {
    expect(() => parseCatalog({ stories: [entry({ route })] })).toThrow(ContentError);
  });

  it('rejects audio without a duration and a bad sha', () => {
    expect(() => parseCatalog({ stories: [entry({ duration: null })] })).toThrow(/duration/);
    expect(() => parseCatalog({ stories: [entry({ audio: 'abc' })] })).toThrow(/sha256/);
  });

  it('rejects a published value that is not a date', () => {
    expect(() => parseCatalog({ stories: [entry({ published: 'yes' })] })).toThrow(/published/);
  });

  it('reads an absent picture as the fallback', () => {
    const withoutArt: Record<string, unknown> = { ...entry() };
    delete withoutArt.art;
    expect(parseCatalog({ stories: [withoutArt] }).stories[0]?.art).toBeNull();
    expect(parseCatalog({ stories: [entry({ art: null })] }).stories[0]?.art).toBeNull();
  });

  it('reads an author, and none as the family\'s own story', () => {
    expect(parseCatalog({ stories: [entry({ author: 'Mia' })] }).stories[0]?.author).toBe('Mia');
    const withoutAuthor: Record<string, unknown> = { ...entry() };
    delete withoutAuthor.author;
    expect(parseCatalog({ stories: [withoutAuthor] }).stories[0]?.author).toBeNull();
  });

  it('reads a film, and none in a story without one', () => {
    expect(parseCatalog({ stories: [entry({ film: 'aBc-_123456' })] }).stories[0]?.film).toBe('aBc-_123456');
    const withoutFilm: Record<string, unknown> = { ...entry() };
    delete withoutFilm.film;
    expect(parseCatalog({ stories: [withoutFilm] }).stories[0]?.film).toBeNull();
  });

  it.each(['', 'https://youtu.be/aBc-_123456', 'aBc-_12345', 'aBc-_12345"'])('rejects the film %j', (film) => {
    expect(() => parseCatalog({ stories: [entry({ film })] })).toThrow(/film/);
  });

  it('reads a still only of a film, and none and not alone in a story without the fields', () => {
    const film = 'aBc-_123456';
    expect(parseCatalog({ stories: [entry({ film, still: 'siil.webp', alone: true })] }).stories[0]).toMatchObject({ still: 'siil.webp', alone: true });
    const without: Record<string, unknown> = { ...entry() };
    delete without.still;
    delete without.alone;
    expect(parseCatalog({ stories: [without] }).stories[0]).toMatchObject({ still: null, alone: false });
    expect(() => parseCatalog({ stories: [entry({ still: 'siil.webp' })] })).toThrow(/without a film/);
    for (const still of ['siil.svg', '../siil.webp', '']) expect(() => parseCatalog({ stories: [entry({ film, still })] })).toThrow(/still/);
    expect(() => parseCatalog({ stories: [{ ...entry(), alone: 'yes' }] })).toThrow(/alone/);
  });

  it('reads a voice, and none as the reader\'s own', () => {
    expect(parseCatalog({ stories: [entry({ voice: 'higgs' })] }).stories[0]?.voice).toBe('higgs');
    const withoutVoice: Record<string, unknown> = { ...entry() };
    delete withoutVoice.voice;
    expect(parseCatalog({ stories: [withoutVoice] }).stories[0]?.voice).toBeNull();
    expect(() => parseCatalog({ stories: [{ ...entry(), voice: 'mari' }] })).toThrow(/voice/);
  });

  it.each(['', ' Mia', 'Mia\n', 'M'.repeat(41)])('rejects the author %j', (author) => {
    expect(() => parseCatalog({ stories: [entry({ author })] })).toThrow(/author/);
  });

  it('takes a webp picture name', () => {
    expect(parseCatalog({ stories: [entry({ art: 'siil.webp' })] }).stories[0]?.art).toBe('siil.webp');
  });

  it.each(['siil', 'Siil.svg', '../siil.svg', 'siil.svg.png', 'siil.png', 'siil.webp.svg.gif', 'sun', 'art/siil.svg', ''])('rejects the picture name %j', (art) => {
    expect(() => parseCatalog({ stories: [entry({ art })] })).toThrow(/art/);
  });
});

describe('parseStory', () => {
  it('rejects a story whose paragraphs are empty', () => {
    expect(() => parseStory({ title: 'Siil', paragraphs: [] }, entry())).toThrow(/no paragraphs/);
    expect(() => parseStory({ title: 'Siil', paragraphs: [{ text: '  ', start: 1 }] }, entry())).toThrow(ContentError);
  });

  it('rejects a title other than the catalog one', () => {
    expect(() => parseStory({ title: 'Teine', paragraphs: [{ text: 'Üks.', start: 1 }] }, entry())).toThrow(/title/);
  });

  it('needs rising starts within the audio, and none without audio', () => {
    const paragraphs = (starts: (number | null)[]) => starts.map((start) => ({ text: 'Lause.', start }));
    expect(parseStory({ title: 'Siil', paragraphs: paragraphs([1, 5]) }, entry()).paragraphs).toHaveLength(2);
    expect(() => parseStory({ title: 'Siil', paragraphs: paragraphs([5, 1]) }, entry())).toThrow(/start/);
    expect(() => parseStory({ title: 'Siil', paragraphs: paragraphs([1, 61]) }, entry())).toThrow(/start/);
    expect(() => parseStory({ title: 'Siil', paragraphs: paragraphs([1]) }, entry({ duration: null, audio: null }))).toThrow(/no audio/);
    expect(parseStory({ title: 'Siil', paragraphs: paragraphs([null]) }, entry({ duration: null, audio: null })).paragraphs[0]?.start).toBeNull();
  });
});

describe('storiesFor', () => {
  it('keeps unpublished stories out of the public build', () => {
    const catalog = parseCatalog({ stories: [entry(), entry({ route: 'peres', published: null })] });
    expect(storiesFor('public', catalog).map(({ route }) => route)).toEqual(['siil']);
    expect(storiesFor('family', catalog).map(({ route }) => route)).toEqual(['siil', 'peres']);
  });
});

const SVG = (inner: string, root = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800"') => `<svg ${root}>${inner}</svg>`;
const GOOD = '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050818"/></linearGradient>'
  + '<filter id="b"><feGaussianBlur stdDeviation="4"/></filter></defs>'
  + '<rect width="600" height="800" fill="url(#g)"/><g transform="translate(10 20) scale(1.5)"><path d="M0 0L5 5Z" filter="url(#b)" opacity="0.5"/></g>';

describe('checkArt', () => {
  it('passes every picture in the repo', () => {
    for (const dir of ['demo/art', 'src/art']) {
      for (const file of readdirSync(dir).filter((name) => name.endsWith('.svg'))) expect(() => { checkArt(readFileSync(`${dir}/${file}`, 'utf8'), file); }).not.toThrow();
    }
  });

  it('fails a long bad transform at once, not after backtracking', () => {
    const value = `${Array.from({ length: 40 }, () => 'rotate(1)').join('          ')} x`;
    const started = performance.now();
    expect(() => { checkArt(SVG(`<g transform="${value}"></g>`), 'slow'); }).toThrow(ContentError);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('passes the allowed constructs', () => {
    expect(() => { checkArt(SVG(GOOD), 'good'); }).not.toThrow();
  });

  it.each([
    ['a script', '<script>alert(1)</script>'],
    ['a foreignObject', '<foreignObject width="10" height="10"></foreignObject>'],
    ['an external href', '<image href="https://example.com/x.png" width="10" height="10"/>'],
    ['an href on a use', '<use href="#g"/>'],
    ['an xlink:href', '<use xlink:href="#g"/>'],
    ['a set on href', '<a><set attributeName="href" to="javascript:alert(1)"/></a>'],
    ['an animate on href', '<animate attributeName="href" values="javascript:alert(1)"/>'],
    ['a style attribute with url()', '<rect width="1" height="1" style="fill: url(https://example.com/x)"/>'],
    ['a style element', '<style>rect { fill: red }</style>'],
    ['an event handler', '<rect width="1" height="1" onclick="alert(1)"/>'],
    ['a load handler on a circle', '<circle r="1" onload="alert(1)"/>'],
    ['an external url()', '<rect width="1" height="1" fill="url(https://example.com/x#a)"/>'],
    ['a url() to a missing id', '<rect width="1" height="1" fill="url(#nope)"/>'],
    ['javascript in a value', '<rect width="1" height="1" fill="javascript:alert(1)"/>'],
    ['a comment', '<!-- note -->'],
    ['text', '<g>hello</g>'],
    ['an entity', '<rect width="1" height="1" fill="&red;"/>'],
    ['CDATA', '<g><![CDATA[x]]></g>'],
    ['a nested svg', '<svg viewBox="0 0 1 1"></svg>'],
    ['an unclosed element', '<g>'],
    ['a stray closing tag', '</g>'],
    ['a duplicate attribute', '<rect width="1" width="2"/>'],
    ['a single-quoted attribute', "<rect width='1'/>"],
  ])('fails %s', (_, inner) => {
    expect(() => { checkArt(SVG(GOOD + inner), 'bad'); }).toThrow(ContentError);
  });

  it.each([
    ['a DOCTYPE', `<!DOCTYPE svg [<!ENTITY red "#f00">]>${SVG(GOOD)}`],
    ['an XML declaration', `<?xml version="1.0"?>${SVG(GOOD)}`],
    ['a second root', SVG(GOOD) + SVG('')],
    ['text after the root', `${SVG(GOOD)}x`],
    ['another root element', '<g></g>'],
    ['another viewBox', SVG(GOOD, 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"')],
    ['no viewBox', SVG(GOOD, 'xmlns="http://www.w3.org/2000/svg"')],
    ['another namespace', SVG(GOOD, 'xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 600 800"')],
    ['no namespace', SVG(GOOD, 'viewBox="0 0 600 800"')],
    ['a byte order mark', `\ufeff${SVG(GOOD)}`],
    ['a no-break space between attributes', SVG('<rect\u00a0width="1"/>')],
    ['a namespace prefix', SVG(GOOD, 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 600 800"')],
    ['an oversized file', SVG(GOOD + '<g></g>'.repeat(ART_MAX_BYTES / 7 + 1))],
  ])('fails %s', (_, svg) => {
    expect(() => { checkArt(svg, 'bad'); }).toThrow(ContentError);
  });
});

describe('parseCompose', () => {
  const choice = (id: string) => [{ id, name: 'Nimi' }];
  it('reads the cast, the places and the kinds', () => {
    expect(parseCompose({ cast: choice('siil'), places: choice('mets'), kinds: choice('naljakas') }).cast).toEqual([{ id: 'siil', name: 'Nimi' }]);
  });

  it.each([
    ['an empty list', { cast: [], places: choice('mets'), kinds: choice('a') }],
    ['a missing list', { cast: choice('siil'), kinds: choice('a') }],
    ['a bad id', { cast: choice('Siil'), places: choice('mets'), kinds: choice('a') }],
    ['an id twice', { cast: [...choice('siil'), ...choice('siil')], places: choice('mets'), kinds: choice('a') }],
    ['an empty name', { cast: [{ id: 'siil', name: ' ' }], places: choice('mets'), kinds: choice('a') }],
  ])('rejects %s', (_, value) => {
    expect(() => parseCompose(value)).toThrow(ContentError);
  });
});

describe('parseMaking', () => {
  const words = { et: 'Siil', en: 'Hedgehog' };
  const picture = { picture: 'siil.webp', alt: words };

  it('reads the demo page', () => {
    const { sections } = parseMaking(JSON.parse(readFileSync('demo/making.json', 'utf8')));
    expect(sections.map(({ pictures, rows }) => [pictures.length, rows.length])).toEqual([[1, 0], [0, 0], [2, 0], [0, 2]]);
    expect(sections[0]).toMatchObject({ heading: null, link: null });
  });

  it.each([
    ['no sections', { sections: [] }],
    ['an empty section', { sections: [{ heading: words }] }],
    ['words in one language', { sections: [{ paragraphs: [{ et: 'Siil' }] }] }],
    ['a picture without its alt', { sections: [{ pictures: [{ picture: 'siil.webp' }] }] }],
    ['a picture outside its folder', { sections: [{ pictures: [{ ...picture, picture: '../siil.webp' }] }] }],
    ['a link that is not https', { sections: [{ link: { href: 'javascript:alert(1)', text: words } }] }],
  ])('rejects %s', (_, value) => {
    expect(() => parseMaking(value)).toThrow(ContentError);
  });
});

/** A RIFF WEBP file of one chunk, with the header fields set and the rest zero. */
function webp(chunk: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number, payload = 64): Uint8Array {
  const bytes = new Uint8Array(20 + payload);
  const view = new DataView(bytes.buffer);
  const put = (at: number, ascii: string) => { for (const [i, c] of [...ascii].entries()) bytes[at + i] = c.charCodeAt(0); };
  put(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  put(8, 'WEBP');
  put(12, chunk);
  view.setUint32(16, payload, true);
  if (chunk === 'VP8 ') {
    bytes.set([0x9d, 0x01, 0x2a], 23);
    view.setUint16(26, width, true);
    view.setUint16(28, height, true);
  } else if (chunk === 'VP8L') {
    bytes[20] = 0x2f;
    view.setUint32(21, (width - 1) | ((height - 1) << 14), true);
  }
  return bytes;
}

describe('checkWebp', () => {
  it('passes every webp picture in the repo', () => {
    const files = readdirSync('demo/art').filter((name) => name.endsWith('.webp'));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) checkWebp(readFileSync(`demo/art/${name}`), name);
  });

  it.each([[600, 800], [1200, 1600]])('passes lossy and lossless at %ix%i', (width, height) => {
    checkWebp(webp('VP8 ', width, height), 'good');
    checkWebp(webp('VP8L', width, height), 'good');
  });

  it.each([
    ['the wrong size', webp('VP8 ', 800, 600)],
    ['a lossless one of the wrong size', webp('VP8L', 600, 801)],
    ['an extended file, which may carry metadata or animation', webp('VP8X', 600, 800)],
    ['a VP8 frame that is not a key frame', (() => { const bytes = webp('VP8 ', 600, 800); bytes[20] = 1; return bytes; })()],
    ['a VP8L image of another version', (() => { const bytes = webp('VP8L', 600, 800); bytes[24] = (bytes[24] ?? 0) | 0x20; return bytes; })()],
    ['a RIFF size other than the file\'s', (() => { const bytes = webp('VP8 ', 600, 800); bytes[4] = 1; return bytes; })()],
    ['a second chunk after the image', (() => { const bytes = webp('VP8 ', 600, 800); const longer = new Uint8Array(bytes.byteLength + 12); longer.set(bytes); new DataView(longer.buffer).setUint32(4, longer.byteLength - 8, true); return longer; })()],
    ['a PNG renamed .webp', readFileSync('public/icon-512.png')],
    ['a file over the limit', webp('VP8 ', 600, 800, WEBP_MAX_BYTES)],
  ])('fails %s', (_, bytes) => {
    expect(() => { checkWebp(bytes, 'bad'); }).toThrow(ContentError);
  });
});

describe('checkWideWebp', () => {
  it('passes 1280x720 and nothing else, up to its size', () => {
    expect(() => { checkWideWebp(webp('VP8 ', 1280, 720), 'wide'); }).not.toThrow();
    expect(() => { checkWideWebp(webp('VP8 ', 600, 800), 'cover'); }).toThrow(/600x800/);
    expect(() => { checkWideWebp(webp('VP8 ', 1280, 720, WIDE_MAX_BYTES), 'big'); }).toThrow(/bytes/);
    expect(() => { checkWideWebp(webp('VP8X', 1280, 720), 'extended'); }).toThrow(ContentError);
  });
});
