// A story's film (docs/content.md `film`): its buttons, on the story page and in the listening
// view, and the view it plays in.
// YouTube's player is loaded by the tap that opens it, from its no-cookie address, and removed
// when the view closes, so nothing of YouTube's is on a page where no one asked for the film.
import { need } from './stories.ts';

export interface Film {
  /** The open story's film, or null for a story without one. */
  readonly show: (id: string | null, title: string) => void;
  readonly close: () => void;
}

/** `beforeOpen` runs before the film starts: the reading stops for it. */
export function startFilm(beforeOpen: () => void): Film {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-film-open]');
  const view = need<HTMLDialogElement>('[data-film]');
  const frame = need<HTMLElement>('[data-film-frame]');
  let film: { readonly id: string; readonly title: string } | null = null;

  const open = () => {
    if (!film) return;
    beforeOpen();
    const player = document.createElement('iframe');
    player.title = film.title;
    player.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    // YouTube refuses to play for a page that does not say where it is.
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    player.src = `https://www.youtube-nocookie.com/embed/${film.id}?autoplay=1&playsinline=1&rel=0`;
    frame.replaceChildren(player);
    view.showModal();
  };
  buttons.forEach((button) => { button.addEventListener('click', open); });
  need<HTMLButtonElement>('[data-film-close]').addEventListener('click', () => { view.close(); });
  view.addEventListener('close', () => { frame.replaceChildren(); });

  return {
    show: (id, title) => {
      film = id === null ? null : { id, title };
      buttons.forEach((button) => { button.hidden = film === null; });
    },
    close: () => { if (view.open) view.close(); },
  };
}
