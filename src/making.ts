// The page on how a story becomes a film, `#kuidas-film`: the content's own words and pictures
// (docs/content.md "making.json"), then every story that has a film. The pictures are not kept
// for offline, so one that cannot be had leaves its place, and comes back with the network.
import { watchButton } from './actions.ts';
import { pictureImage } from './art.ts';
import type { BuiltStory, Making, MakingPicture, MakingSection, Words } from './content.ts';
import type { CopyKey, Locale } from './copy.ts';
import { make } from './dom.ts';
import { wideImage } from './ending.ts';

export interface MakingOptions {
  readonly making: Making;
  /** The stories with a film, in the order they are shown. */
  readonly films: readonly BuiltStory[];
  readonly text: (key: CopyKey) => string;
  readonly locale: () => Locale;
  readonly watch: (route: string) => void;
}

/** Fills `root` in the page's language; the answer fills it again after a switch. */
export function startMaking(root: HTMLElement, { making, films, text, locale, watch }: MakingOptions): () => void {
  const say = (words: Words) => words[locale()];

  function figure({ picture, alt, caption }: MakingPicture): HTMLElement {
    const node = make('figure');
    const image = pictureImage(picture, 'lazy');
    image.width = 1280;
    image.height = 720;
    image.alt = say(alt);
    image.addEventListener('error', () => { node.hidden = true; });
    node.append(make('div', 'wide-picture', image));
    if (caption) node.append(make('figcaption', '', say(caption)));
    return node;
  }

  function part({ heading, paragraphs, pictures, rows, link }: MakingSection): HTMLElement {
    const node = make('section', 'making-part');
    const words = make('div', 'making-words');
    if (heading) words.append(make('h2', '', say(heading)));
    words.append(...paragraphs.map((paragraph) => make('p', '', say(paragraph))));
    if (words.childElementCount) node.append(words);
    if (pictures.length) {
      const box = make('div', pictures.length > 1 ? 'making-pictures is-many' : 'making-pictures');
      box.append(...pictures.map(figure));
      node.append(box);
    }
    if (rows.length) {
      const list = make('dl', 'making-rows');
      list.append(...rows.map((row) => make('div', '', make('dt', '', say(row.name)), make('dd', '', say(row.text)))));
      node.append(list);
    }
    if (link) {
      const anchor = make('a', 'making-link', say(link.text));
      anchor.href = link.href;
      node.append(anchor);
    }
    return node;
  }

  function filmPart(): HTMLElement {
    const node = make('section', 'making-part making-films');
    // Hidden offline with its buttons.
    node.dataset.watch = '';
    const list = make('div', 'making-film-list');
    list.append(...films.map((story) => {
      const title = make('span', 'making-film-title', story.title);
      title.lang = 'et';
      const button = watchButton('making-film', make('span', 'wide-picture', wideImage(story)), title);
      button.addEventListener('click', () => { watch(story.route); });
      return button;
    }));
    node.append(make('h2', '', text('watchFilms')), list);
    return node;
  }

  const body = make('div', 'making-body');
  root.append(body);
  function show(): void {
    body.replaceChildren(...making.sections.map(part), ...(films.length ? [filmPart()] : []));
  }
  window.addEventListener('online', () => { if (body.querySelector('figure[hidden]')) show(); });
  return show;
}
