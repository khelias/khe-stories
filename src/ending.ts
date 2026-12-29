// What stands under a story's text: the next story, with its film and its reading, the page on
// how a film is made and the list. A reading that ends with none to follow comes here too
// (stories.ts `ended`), so a story never ends in empty space.
import { createActions, isPlainClick, type Labels } from './actions.ts';
import { pictureImage, pictureUrl } from './art.ts';
import type { BuiltStory } from './content.ts';
import type { CopyKey } from './copy.ts';
import { make } from './dom.ts';
import { storyPath, viewPath } from './addresses.ts';

export interface EndingOptions {
  readonly base: string;
  readonly text: (key: CopyKey) => string;
  readonly labels: (route: string) => Labels;
  /** Whether this build has the page on how a film is made. */
  readonly making: boolean;
  readonly watch: (route: string) => void;
  /** Opens the story in this one's place and plays it, inside the tap. */
  readonly start: (route: string) => void;
}

export interface Ending {
  /** Offers a story, or none: then only the links stand here. */
  readonly offer: (story: BuiltStory | null) => void;
  readonly showLabels: () => void;
  /** Brings it on the screen. */
  readonly bring: () => void;
}

/** A film's still, or the story's picture without one or while the still cannot be had (it is
 *  not kept for offline). */
export function wideImage(story: BuiltStory): HTMLImageElement {
  const image = pictureImage(story.stillPicture ?? story.picture, 'lazy');
  image.classList.toggle('is-cover', story.stillPicture === null);
  if (story.stillPicture !== null) {
    image.addEventListener('error', () => {
      image.classList.add('is-cover');
      image.src = pictureUrl(story.picture);
    }, { once: true });
  }
  return image;
}

function link(address: string, key: CopyKey): HTMLAnchorElement {
  const node = make('a');
  node.href = address;
  node.dataset.i18n = key;
  return node;
}

export function startEnding(root: HTMLElement, { base, text, labels, making, watch, start }: EndingOptions): Ending {
  const label = make('h2');
  label.id = 'ending-title';
  label.tabIndex = -1;
  label.dataset.i18n = 'nextStory';
  const picture = make('div', 'wide-picture');
  const title = make('h3');
  title.lang = 'et';
  const actions = createActions(text, make('a'));
  const next = make('div', 'ending-next', label, picture, title, actions.box);
  const links = make('p', 'ending-links');
  if (making) links.append(link(base + viewPath('making'), 'making'));
  links.append(link(base + viewPath('library'), 'pathList'));
  root.append(next, links);

  let offered: BuiltStory | null = null;
  const showLabels = () => { if (offered) actions.show(offered, labels(offered.route)); };
  actions.watch.addEventListener('click', () => { if (offered) watch(offered.route); });
  actions.listen.addEventListener('click', (event) => {
    if (!offered || !isPlainClick(event)) return;
    event.preventDefault();
    start(offered.route);
  });

  return {
    offer(story) {
      offered = story;
      next.hidden = story === null;
      if (!story) return;
      picture.replaceChildren(wideImage(story));
      title.textContent = story.title;
      actions.listen.href = base + storyPath(story.route);
      showLabels();
    },
    showLabels,
    bring() {
      root.scrollIntoView({ block: root.offsetHeight < window.innerHeight ? 'end' : 'start' });
    },
  };
}
