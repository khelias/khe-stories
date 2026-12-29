// A story's picture: its own file from the content (estate ADR-031 point 10), or the fallback night
// scene. Always an <img>, never inline, so nothing in a file reaches the page.
import fallback from './art/night.svg';

/** A story's picture's address, or the fallback's. */
export const pictureUrl = (picture: string | null): string => picture ?? fallback;

export function pictureImage(picture: string | null, loading: 'eager' | 'lazy' = 'eager'): HTMLImageElement {
  const image = document.createElement('img');
  image.loading = loading;
  image.src = pictureUrl(picture);
  image.alt = '';
  image.decoding = 'async';
  return image;
}

/** The card's picture. */
export function renderArt(picture: string | null): HTMLElement {
  const span = document.createElement('span');
  span.className = 'story-art';
  span.setAttribute('aria-hidden', 'true');
  span.append(pictureImage(picture, 'lazy'));
  return span;
}

/** The player's tile, drawn with the open story's picture. */
export function drawTile(tile: HTMLElement, picture: string | null): void {
  tile.replaceChildren(pictureImage(picture));
}

/** A picture lighter than this lights up a dark room: the day scenes are 0.3 and more, the night scenes under 0.2. */
const DAY_LIGHT = 0.25;

/** How light a loaded picture is on the whole, 0 to 1 as the eye takes it in; 0 when it cannot be read. */
export function lightOf(image: HTMLImageElement): number {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d');
  if (!g || !image.naturalWidth) return 0;
  g.drawImage(image, 0, 0, 32, 32);
  const { data } = g.getImageData(0, 0, 32, 32);
  const linear = (value = 0) => (value / 255) ** 2.2;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]);
  return sum / (32 * 32);
}

/** Marks the picture's box while a day scene is in it, which the listening view then dims. A
 *  picture still loading counts as one, so that none lights up the room before it is known. */
export function markDay(box: HTMLElement, image: HTMLImageElement): void {
  box.toggleAttribute('data-day', true);
  image.addEventListener('load', () => { if (image.parentElement === box) box.toggleAttribute('data-day', lightOf(image) > DAY_LIGHT); }, { once: true });
}
