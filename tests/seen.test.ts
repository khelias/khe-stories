import { describe, expect, it } from 'vitest';
import { nearEnd } from '../src/resume.ts';
import { parseSeen, withSeen } from '../src/seen.ts';

describe('what was watched or heard to its end', () => {
  it('reads only what it wrote', () => {
    expect(parseSeen('{"a":"film","b":"heard"}')).toEqual({ a: 'film', b: 'heard' });
    expect(parseSeen('{"a":"film","b":1,"c":"seen"}')).toEqual({ a: 'film' });
    for (const broken of [null, '', 'nope', 'null', '[]', '"film"', '3']) expect(parseSeen(broken)).toEqual({});
  });

  it('keeps a film\'s mark when the story is heard later, and not the other way round', () => {
    expect(withSeen({ a: 'film' }, 'a', 'heard')).toEqual({ a: 'film' });
    expect(withSeen({ a: 'heard' }, 'a', 'film')).toEqual({ a: 'film' });
    expect(withSeen({ a: 'film' }, 'b', 'heard')).toEqual({ a: 'film', b: 'heard' });
  });

  it('counts the last 20 s as the end, but not of something hardly begun', () => {
    expect(nearEnd(79.9, 100)).toBe(false);
    expect(nearEnd(80, 100)).toBe(true);
    expect(nearEnd(100, 100)).toBe(true);
    expect(nearEnd(2, 15)).toBe(false);
    expect(nearEnd(0, 0)).toBe(false);
    expect(nearEnd(5, Number.NaN)).toBe(false);
  });
});
