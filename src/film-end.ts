// What takes the player's place when a film ends: the next film, one tap away, and the same one
// again. Nothing starts by itself.
import { AGAIN_ICON, WATCH_ICON } from './actions.ts';
import type { BuiltStory } from './content.ts';
import type { CopyKey } from './copy.ts';
import { make } from './dom.ts';
import { wideImage } from './ending.ts';

export interface FilmEndOptions {
  /** The film after this one; null when there is no other. */
  readonly next: BuiltStory | null;
  readonly text: (key: CopyKey) => string;
  readonly watch: (story: BuiltStory) => void;
  readonly again: () => void;
}

function nextButton(next: BuiltStory, { text, watch }: FilmEndOptions): HTMLButtonElement {
  const ring = make('span', 'film-next-play');
  ring.innerHTML = WATCH_ICON;
  const title = make('span', 'film-next-title', next.title);
  title.lang = 'et';
  const button = make('button', 'film-next', make('span', 'film-next-label', text('nextFilm')), make('span', 'wide-picture', wideImage(next), ring), title);
  button.type = 'button';
  button.addEventListener('click', () => { watch(next); });
  return button;
}

/** The view, and the button that takes the focus. */
export function renderFilmEnd(options: FilmEndOptions): { view: HTMLElement; first: HTMLButtonElement } {
  const again = make('button', 'film-again', make('span', '', options.text('filmAgain')));
  again.type = 'button';
  again.insertAdjacentHTML('afterbegin', AGAIN_ICON);
  again.addEventListener('click', options.again);
  const buttons = options.next ? [nextButton(options.next, options), again] : [again];
  return { view: make('div', 'film-end', ...buttons), first: buttons[0] ?? again };
}
