// Which stories were watched or heard to their end, in this browser's localStorage. It only
// marks them: nothing is hidden or moved for it.
import { storage } from './storage.ts';

export type Seen = 'film' | 'heard';

export const SEEN_KEY = 'unejanku:v1:seen';

export function parseSeen(text: string | null): Record<string, Seen> {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, Seen] => entry[1] === 'film' || entry[1] === 'heard'));
  } catch {
    return {};
  }
}

/** The marks with this one added; a film's stays when the story is heard later. */
export const withSeen = (seen: Readonly<Record<string, Seen>>, route: string, how: Seen): Record<string, Seen> => ({ ...seen, [route]: seen[route] === 'film' ? 'film' : how });

/** Read once; where storage is blocked the marks last for this page. */
let marks: Record<string, Seen> | null = null;
const known = () => marks ??= parseSeen(storage.get(SEEN_KEY));

export const seenOf = (route: string): Seen | null => known()[route] ?? null;

export function markSeen(route: string, how: Seen): void {
  if (withSeen(known(), route, how)[route] === known()[route]) return;
  // Another tab may have marked others meanwhile.
  marks = withSeen({ ...known(), ...parseSeen(storage.get(SEEN_KEY)) }, route, how);
  storage.set(SEEN_KEY, JSON.stringify(marks));
}
