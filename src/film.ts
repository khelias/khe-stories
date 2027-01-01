// A story's film (docs/content.md `film`): the view it plays in, and the button in the
// listening view; the path, a story's page and end, and the page on how a film is made open it too.
// YouTube's player is loaded by the tap that opens it, from its no-cookie address, and removed
// when the view closes, so nothing of YouTube's is on a page where no one asked for the film.
// With `enablejsapi` the player posts what YouTube's own IFrame API script would read: its state
// and time. That script is not loaded. Should the messages stop, a film ends in YouTube's own way.
import { backCloses } from '@khelias/ui/back';
import type { BuiltStory } from './content.ts';
import type { CopyKey } from './copy.ts';
import { renderFilmEnd } from './film-end.ts';
import { nearEnd } from './resume.ts';
import { need } from './stories.ts';

const PLAYER = 'https://www.youtube-nocookie.com';
const ENDED = 0;
const ASK_EVERY_MS = 500;
const ASK_TIMES = 60;

export interface Film {
  /** The open story, whose film the listening view's button opens; hidden for a story without one. */
  readonly show: (story: BuiltStory) => void;
  readonly open: (story: BuiltStory) => void;
  readonly close: () => void;
}

export interface FilmOptions {
  readonly text: (key: CopyKey) => string;
  /** The film to offer when this one ends; null when there is no other. */
  readonly next: (story: BuiltStory) => BuiltStory | null;
  readonly onOpen: (story: BuiltStory) => void;
  /** Watched to its end, or as good as. */
  readonly onSeen: (story: BuiltStory) => void;
  /** Runs before a film starts: the reading stops for it. */
  readonly beforeOpen: () => void;
  /** The network came or went, and with it every film button. */
  readonly onNetwork: () => void;
}

export function startFilm({ text, next, onOpen, onSeen, beforeOpen, onNetwork }: FilmOptions): Film {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-film-open]');
  const view = need<HTMLDialogElement>('[data-film]');
  const frame = need<HTMLElement>('[data-film-frame]');
  const heading = need<HTMLElement>('[data-film-title]');
  const close = need<HTMLButtonElement>('[data-film-close]');
  let shown: BuiltStory | null = null;

  /** The film in the player, and how far it is. */
  let playing: { readonly story: BuiltStory; readonly player: HTMLIFrameElement; t: number; d: number } | null = null;
  let asking: ReturnType<typeof setInterval> | undefined;

  function mark(ended: boolean): void {
    if (playing && (ended || nearEnd(playing.t, playing.d))) onSeen(playing.story);
  }

  function stop(ended = false): void {
    clearInterval(asking);
    mark(ended);
    playing = null;
    frame.replaceChildren();
  }

  function start(story: BuiltStory): void {
    if (story.film === null) return;
    stop();
    heading.textContent = story.title;
    const player = document.createElement('iframe');
    player.title = story.title;
    player.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    // YouTube refuses to play for a page that does not say where it is.
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    player.src = `${PLAYER}/embed/${story.film}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`;
    playing = { story, player, t: 0, d: 0 };
    frame.replaceChildren(player);
    // The player posts only to a page that asked, and hears the question once it has loaded.
    player.addEventListener('load', () => {
      if (playing?.player !== player) return;
      const ask = () => { player.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), PLAYER); };
      let left = ASK_TIMES;
      ask();
      clearInterval(asking);
      asking = setInterval(() => { if (left-- > 0) ask(); else clearInterval(asking); }, ASK_EVERY_MS);
    });
    onOpen(story);
  }

  function showEnd(story: BuiltStory): void {
    stop(true);
    if (!navigator.onLine) {
      view.close();
      return;
    }
    const { view: end, first } = renderFilmEnd({ next: next(story), text, watch: startHere, again: () => { startHere(story); } });
    frame.replaceChildren(end);
    first.focus({ preventScroll: true });
  }

  /** From the view shown at a film's end, whose button is gone then. */
  function startHere(story: BuiltStory): void {
    start(story);
    close.focus({ preventScroll: true });
  }

  window.addEventListener('message', ({ source, origin, data }) => {
    if (!playing || origin !== PLAYER || source !== playing.player.contentWindow || typeof data !== 'string') return;
    let info: { playerState?: unknown; currentTime?: unknown; duration?: unknown } | null;
    try {
      info = (JSON.parse(data) as { info?: typeof info } | null)?.info ?? null;
    } catch {
      return;
    }
    clearInterval(asking);
    if (typeof info !== 'object' || info === null) return;
    if (typeof info.currentTime === 'number') playing.t = info.currentTime;
    if (typeof info.duration === 'number') playing.d = info.duration;
    if (info.playerState === ENDED) showEnd(playing.story);
  });

  const open = (story: BuiltStory) => {
    if (story.film === null || view.open) return;
    beforeOpen();
    start(story);
    view.showModal();
  };
  buttons.forEach((button) => { button.addEventListener('click', () => { if (shown) open(shown); }); });
  close.addEventListener('click', () => { view.close(); });
  view.addEventListener('close', () => { stop(); });
  backCloses(view);
  window.addEventListener('pagehide', () => { mark(false); });
  // Without the network no film can be offered.
  window.addEventListener('offline', () => { if (view.open && !playing) view.close(); });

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
