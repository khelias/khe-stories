// "Vaata filmi" and "Kuula" side by side, for the path and a story's end. The film stands first
// where a story has one; without it, or offline (film.ts), "Kuula" takes its place and look.
import type { BuiltStory } from './content.ts';
import type { CopyKey } from './copy.ts';
import { make } from './dom.ts';
import type { Seen } from './seen.ts';

export const WATCH_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 1.8v12.4L14 8z"/></svg>';
const LISTEN_ICON = '<svg class="icon-listen" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.5" height="6.5" rx="2"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="2"/></svg>';

export const AGAIN_ICON = '<svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.6 8.2A7.8 7.8 0 1 1 4.2 12.6M5.2 3.8v4.7h4.7"/></svg>';
const SEEN_MARK = '<span class="seen-mark" aria-hidden="true"><svg class="icon-line" viewBox="0 0 24 24" focusable="false"><path d="M5.5 12.8l4.3 4.3 9-9.5"/></svg></span>';
const PLAYING_ICON = '<svg class="icon-playing" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><rect x="1.5" y="7" width="3.4" height="9" rx="1.7"/><rect x="7.3" y="2" width="3.4" height="14" rx="1.7"/><rect x="13.1" y="5" width="3.4" height="11" rx="1.7"/></svg>';

/** Puts the gold tick of a story seen to its end, with its word, into `node`; the result shows it. */
export function seenMark(node: HTMLElement, text: (key: CopyKey) => string, wordClass = ''): (how: Seen | null) => void {
  const word = make('span', wordClass);
  node.innerHTML = SEEN_MARK;
  node.append(word);
  return (how) => {
    node.hidden = how === null;
    if (how !== null) word.textContent = text(how === 'film' ? 'seenFilm' : 'seenHeard');
  };
}

/** A link's own click, not one that asks the browser for a new tab or window. */
export const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A button that opens a film; hidden offline by its attribute. */
export function watchButton(className: string, ...children: (Node | string)[]): HTMLButtonElement {
  const button = make('button', className, ...children);
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.dataset.watch = '';
  return button;
}

export interface Labels {
  readonly action: string;
  /** How long it is, or how much is left; empty for a story that is only read. */
  readonly length: string;
  /** Whether listening goes on from where it stopped. */
  readonly resumes: boolean;
  /** Whether it is playing now. */
  readonly playing?: boolean;
}

export interface Actions<T extends HTMLElement> {
  readonly box: HTMLElement;
  readonly watch: HTMLButtonElement;
  readonly listen: T;
  /** Shows a story's buttons. */
  readonly show: (story: BuiltStory, labels: Labels) => void;
  /** Shows one button of other words. */
  readonly showOne: (label: string) => void;
}

/** `listen` is an empty link where the story opens elsewhere, a button on its own page. */
export function createActions<T extends HTMLElement>(text: (key: CopyKey) => string, listen: T): Actions<T> {
  const watchLabel = make('span');
  const watch = watchButton('pill action action-watch', watchLabel);
  watch.insertAdjacentHTML('afterbegin', WATCH_ICON);
  const label = make('span');
  const length = make('small');
  listen.className = 'pill action action-listen';
  listen.append(label, length);
  listen.insertAdjacentHTML('afterbegin', LISTEN_ICON + PLAYING_ICON);
  const box = make('div', 'actions', watch, listen);

  const put = (words: string, time: string, playing = false) => {
    watchLabel.textContent = text('film');
    label.textContent = words;
    length.textContent = time;
    length.hidden = !time;
    listen.toggleAttribute('data-listens', time !== '');
    listen.toggleAttribute('data-plays', playing);
  };
  return {
    box, watch, listen,
    show(story, { action, length: time, resumes, playing }) {
      watch.hidden = story.film === null;
      // "Kuula edasi" and what is left do not fit beside the film on a phone.
      put(action, time, playing);
      length.classList.toggle('is-spare', resumes);
    },
    showOne(words) {
      watch.hidden = true;
      put(words, '');
    },
  };
}
