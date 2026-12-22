// The line shown while a story is read: a paragraph cut into sentences, each placed by its
// share of the paragraph's letters between its start and the next one's.
import type { Paragraph } from './content.ts';

export interface Line {
  readonly text: string;
  /** Seconds into the audio. */
  readonly start: number;
}

/** Shorter sentences share a line up to this many letters; a longer one is cut at a pause. */
const JOIN = 90;
const LONG = 150;
/** The reader's silence before the next paragraph. */
const PAUSE = 0.8;
// No lookbehind: Safari before 16.4 fails to parse one, and the whole app with it.
const SENTENCE_END = /([.!?…][“”"]?)\s+(?=[„“"A-ZÕÄÖÜŠŽ0-9])/gu;

/** A sentence longer than a line in two, at the pause nearest its middle, until every part fits. */
function cut(sentence: string): string[] {
  if (sentence.length <= LONG) return [sentence];
  const middle = sentence.length / 2;
  const pauses = [...sentence.matchAll(/[,;:]\s/g)].map(({ index }) => index + 1).filter((at) => at > 30 && at < sentence.length - 30);
  if (!pauses.length) return [sentence];
  const at = pauses.reduce((best, each) => (Math.abs(each - middle) < Math.abs(best - middle) ? each : best));
  return [...cut(sentence.slice(0, at)), ...cut(sentence.slice(at).trimStart())];
}

export function linesOf(text: string): string[] {
  const lines: string[] = [];
  for (const part of text.replace(SENTENCE_END, '$1\n').split('\n').flatMap(cut)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + part.length < JOIN) lines[lines.length - 1] = `${last} ${part}`;
    else lines.push(part);
  }
  return lines;
}

/** Every line of a story with audio, the title first: it is read before the first paragraph. */
export function timedLines(title: string, paragraphs: readonly Paragraph[], duration: number): Line[] {
  const timed: Line[] = [{ text: title, start: 0 }];
  paragraphs.forEach(({ text, start }, index) => {
    if (start === null) return;
    const next = paragraphs[index + 1]?.start ?? duration;
    const span = Math.max(0, next - PAUSE - start);
    const lines = linesOf(text);
    const letters = lines.reduce((sum, line) => sum + line.length, 0);
    let before = 0;
    for (const line of lines) {
      timed.push({ text: line, start: start + (span * before) / letters });
      before += line.length;
    }
  });
  return timed;
}
