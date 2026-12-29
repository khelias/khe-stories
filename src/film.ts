// A story's film (docs/content.md `film`): the view it plays in, and the buttons on the story
// page and in the listening view; the path, a story's end and the page on how a film is made
// open it too.
// YouTube's player is loaded by the tap that opens it, from its no-cookie address, and removed
// when the view closes, so nothing of YouTube's is on a page where no one asked for the film.
import type { BuiltStory } from './content.ts';
import { need } from './stories.ts';

export interface Film {
  /** The open story, whose film the buttons on its page open; hidden for a story without one. */
  readonly show: (story: BuiltStory) => void;
  readonly open: (story: BuiltStory) => void;
  readonly close: () => void;
}

export interface FilmOptions {
  /** Runs before a film starts: the reading stops for it. */
  readonly beforeOpen: () => void;
  /** The network came or went, and with it every film button. */
  readonly onNetwork: () => void;
}

export function startFilm({ beforeOpen, onNetwork }: FilmOptions): Film {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-film-open]');
  const view = need<HTMLDialogElement>('[data-film]');
  const frame = need<HTMLElement>('[data-film-frame]');
  const heading = need<HTMLElement>('[data-film-title]');
  let shown: BuiltStory | null = null;

  const open = ({ film, title }: BuiltStory) => {
    if (film === null || view.open) return;
    beforeOpen();
    heading.textContent = title;
    const player = document.createElement('iframe');
    player.title = title;
    player.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    // YouTube refuses to play for a page that does not say where it is.
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    player.src = `https://www.youtube-nocookie.com/embed/${film}?autoplay=1&playsinline=1&rel=0`;
    frame.replaceChildren(player);
    view.showModal();
  };
  buttons.forEach((button) => { button.addEventListener('click', () => { if (shown) open(shown); }); });
  need<HTMLButtonElement>('[data-film-close]').addEventListener('click', () => { view.close(); });
  view.addEventListener('close', () => { frame.replaceChildren(); });

  // A film needs the network: without it every button that opens one ([data-watch]) is gone.
  const showNetwork = () => { document.body.toggleAttribute('data-offline', !navigator.onLine); };
  for (const event of ['online', 'offline']) window.addEventListener(event, () => { showNetwork(); onNetwork(); });
  showNetwork();

  return {
    show: (story) => {
      shown = story;
      buttons.forEach((button) => { button.hidden = story.film === null; });
    },
    open,
    close: () => { if (view.open) view.close(); },
  };
}
