import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPath, byTold, checkPathWebp, parseCatalog, parsePath } from '../src/content.ts';
import { linesOf, timedLines } from '../src/lines.ts';
import { litPath, moonPhase, phaseName } from '../src/moon.ts';

const raw = () => JSON.parse(readFileSync('demo/path.json', 'utf8')) as Record<string, unknown> & { places: Record<string, Record<string, unknown>>; walker: Record<string, unknown> };

describe('path.json', () => {
  it('reads what the app draws, and leaves out places of stories the build does not hold', () => {
    const path = buildPath(parsePath(raw()), new Set(['siil-otsis-und']), (file) => `/assets/${file}`);
    expect(Object.keys(path.places)).toEqual(['siil-otsis-und']);
    expect(path.places['siil-otsis-und']).toMatchObject({ picture: '/assets/house.webp', moon: { x: 0, y: 0.2 } });
    expect(path.plain).toMatchObject({ picture: '/assets/plain.webp', moon: null });
    expect(path.walker.walk).toEqual({ picture: '/assets/walk.webp', frames: 4 });
    expect(path.curtain).toBe('/assets/curtain.webp');
  });

  it.each([
    ['a picture outside path/', (path: ReturnType<typeof raw>) => { path.curtain = '../art/x.webp'; }, /path\.curtain/],
    ['a place that is no route', (path: ReturnType<typeof raw>) => { path.places['Ei Ole'] = path.places['siil-otsis-und'] ?? {}; }, /path\.places/],
    ['a height that is no number', (path: ReturnType<typeof raw>) => { path.places['siil-otsis-und'] = { ...path.places['siil-otsis-und'], ground: [0.5, 'x'] }; }, /ground\[1\]/],
    ['a walker without frames', (path: ReturnType<typeof raw>) => { path.walker.rest = { picture: 'rest.webp', frames: 0 }; }, /rest\.frames/],
    ['no wood', (path: ReturnType<typeof raw>) => { delete path.wood; }, /path\.wood/],
  ])('fails on %s', (_, spoil, problem) => {
    const path = raw();
    spoil(path);
    expect(() => parsePath(path)).toThrow(problem);
  });
});

describe('checkPathWebp', () => {
  const house = () => readFileSync('demo/path/house.webp');
  it('takes a picture that sees through, and one that does not', () => {
    expect(() => { checkPathWebp(house(), 'house'); }).not.toThrow();
    expect(() => { checkPathWebp(readFileSync('demo/art/konn-tahtis-lennata.webp'), 'plain'); }).not.toThrow();
  });
  it('fails on metadata, on an animation and on a chunk of its own', () => {
    const chunk = (name: string) => {
      const body = Buffer.concat([house(), Buffer.from(name), Buffer.from([4, 0, 0, 0]), Buffer.from('leak')]);
      body.writeUInt32LE(body.length - 8, 4);
      return body;
    };
    expect(() => { checkPathWebp(chunk('EXIF'), 'x'); }).toThrow(/chunks/);
    expect(() => { checkPathWebp(chunk('xtra'), 'x'); }).toThrow(/chunks/);
    const animated = house();
    animated[20] = (animated[20] ?? 0) | 0x02;
    expect(() => { checkPathWebp(animated, 'x'); }).toThrow(/alpha flag/);
    const other = house();
    other[24] = (other[24] ?? 0) + 1;
    expect(() => { checkPathWebp(other, 'x'); }).toThrow(/size is not/);
    expect(() => { checkPathWebp(house().subarray(0, 60), 'x'); }).toThrow(/RIFF size/);
  });
});

describe('the path\'s order', () => {
  it('is the order the stories were told in, a season among the months', () => {
    const { stories } = parseCatalog({ stories: ['2026-11-17', '2024-summer', '2026-11-13', '2024-07-01', '2026-11-13'].map((told, i) => ({ route: `r${String(i)}`, title: 't', told })) });
    expect(byTold(stories).map(({ route }) => route)).toEqual(['r1', 'r3', 'r2', 'r4', 'r0']);
  });
});

describe('the moon', () => {
  it('knows a full moon and a new one', () => {
    expect(phaseName(moonPhase(Date.parse('2026-12-24T01:28:00Z')))).toBe('full');
    expect(phaseName(moonPhase(Date.parse('2026-12-09T00:52:00Z')))).toBe('new');
    expect(phaseName(moonPhase(Date.parse('2026-12-17T06:00:00Z')))).toBe('waxing');
    expect(phaseName(moonPhase(Date.parse('2026-12-31T06:00:00Z')))).toBe('waning');
  });
  it('is lit on the right while it grows, thin before the half and full after it', () => {
    expect(litPath(0.25, 50, 40)).toMatch(/^M50\.00 10\.00A40\.00 40\.00 0 0 1 50\.00 90\.00A0\.00 /);
    expect(litPath(0.1, 50, 40)).toMatch(/0 0 1 50\.00 90\.00A.* 0 0 0 50\.00 10\.00Z$/);
    expect(litPath(0.4, 50, 40)).toMatch(/0 0 1 50\.00 90\.00A.* 0 0 1 50\.00 10\.00Z$/);
    expect(litPath(0.6, 50, 40)).toMatch(/0 0 0 50\.00 90\.00A.* 0 0 0 50\.00 10\.00Z$/);
  });
});

describe('the lines shown while a story is read', () => {
  it('are sentences, short ones together and a long one cut at a pause', () => {
    expect(linesOf('„Tere,“ ütles siil. „Kes sa oled?“ Keegi ei vastanud.')).toEqual(['„Tere,“ ütles siil. „Kes sa oled?“ Keegi ei vastanud.']);
    const long = `${'Siil kõndis läbi metsa ja vaatas igasse auku, '.repeat(4)}sest uni oli kadunud.`;
    const cut = linesOf(long);
    expect(cut.length).toBeGreaterThan(1);
    expect(cut.join(' ')).toBe(long);
    expect(Math.max(...cut.map((line) => line.length))).toBeLessThanOrEqual(150);
  });
  it('are placed by their share of the paragraph, after the title', () => {
    const lines = timedLines('Pealkiri', [
      { text: `${'a'.repeat(99)}. ${'B'.repeat(99)}.`, start: 5 },
      { text: 'Lõpp.', start: 25.8 },
    ], 30);
    expect(lines.map(({ start }) => start)).toEqual([0, 5, 15, 25.8]);
  });
});
