// The path (docs/decisions/003): the family build's opening view. Each of the latest stories is
// a place beside a path, the walker goes where the finger scrolls, and a story new to this
// phone waits on the stage at the end. One view over the same stories as the list: what it
// shows comes from the catalog, and `path.json` holds only its pictures (docs/content.md).
import { storyPath, viewPath } from './addresses.ts';
import { createActions, isPlainClick, seenMark, type Labels } from './actions.ts';
import { pictureUrl } from './art.ts';
import type { BuiltStory, PathArea, PathPlace, StoryPath } from './content.ts';
import type { CopyKey } from './copy.ts';
import { make } from './dom.ts';
import type { Seen } from './seen.ts';
import { litPath, moonPhase, phaseName } from './moon.ts';
import { storage } from './storage.ts';

/** How many of the latest stories stand on the path; the list holds them all. */
const PATH_STORIES = 12;
const KNOWN_KEY = 'unejanku:v1:known';
const BLINK_EVERY_MS = 5200;
/** An unfinished story older than this gives way to a new one. */
const LEFT_LATELY_MS = 86_400_000;

function readKnown(): Set<string> | null {
  try {
    const value: unknown = JSON.parse(storage.get(KNOWN_KEY) ?? 'null');
    return Array.isArray(value) ? new Set(value.filter((route) => typeof route === 'string')) : null;
  } catch {
    return null;
  }
}

const writeKnown = (known: ReadonlySet<string>) => { storage.set(KNOWN_KEY, JSON.stringify([...known])); };

/** The story that waits behind the curtain: the newest one with a reading that this phone has
 *  not known. The first visit knows them all, and so does a phone that stores nothing. */
export function newStory(stories: readonly BuiltStory[]): BuiltStory | null {
  const known = readKnown();
  const waiting = known && stories.findLast(({ route, audio }) => audio !== null && !known.has(route));
  // Older news stand at their own places already. A story without its reading yet is still to come.
  const keep = new Set([...(known ?? []), ...stories.filter(({ audio }) => known === null || audio !== null).map(({ route }) => route)]);
  if (waiting) keep.delete(waiting.route);
  writeKnown(keep);
  return waiting ?? null;
}

interface Stop {
  readonly place: PathPlace;
  /** The story here; null on the empty stage. */
  readonly story: BuiltStory | null;
  readonly element: HTMLElement;
}

export interface PathOptions {
  readonly path: StoryPath;
  /** Whether a story was watched or heard to its end on this phone. */
  readonly seen: (route: string) => Seen | null;
  /** In the order they were told (`byTold`). */
  readonly stories: readonly BuiltStory[];
  readonly text: (key: CopyKey) => string;
  /** Whether the empty stage at the end leads to the compose view. */
  readonly compose: boolean;
  readonly base: string;
  /** When what is out of sight may load. */
  readonly quiet: Promise<void>;
  /** The story last left unfinished, and when, in milliseconds. */
  readonly unfinished: () => { readonly route: string; readonly at: number } | null;
  /** The words of the button that reads a story: its action, and how long. */
  readonly labels: (route: string) => Labels;
  /** Starts a story inside the tap; its link then opens the page. */
  readonly start: (route: string) => void;
  /** Opens a story's film over the path. */
  readonly watch: (route: string) => void;
}

export interface PathView {
  /** The stories on the path, in the order of their places. */
  readonly routes: readonly string[];
  readonly show: () => void;
  readonly hide: () => void;
  readonly showLabels: () => void;
  /** A story was opened, here or elsewhere: it is new no longer, and the walker will stand by it when the path is next shown. */
  readonly opened: (route: string) => void;
}

export function startPath(root: HTMLElement, options: PathOptions): PathView {
  const { path, text, base } = options;
  const { walker } = path;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const waiting = newStory(options.stories);
  let curtainOpen = false;

  // Lengths are shares of the view's height; the picture of a place is wider than its step.
  const pictureWidth = path.step + path.overlap;
  const areaStyle = ({ left, top, width, height }: PathArea) => `left:${String((left / pictureWidth) * 100)}%;top:${String(top * 100)}%;width:${String((width / pictureWidth) * 100)}%;height:${String(height * 100)}%`;
  /** A picture that waits for `load`. */
  function laterImage(src: string, className = ''): HTMLImageElement {
    const image = make('img', className);
    image.dataset.src = src;
    image.alt = '';
    image.decoding = 'async';
    return image;
  }
  function placeElement(place: PathPlace, ...children: HTMLElement[]): HTMLElement {
    const element = make('div', 'path-place', laterImage(place.picture, 'path-picture'), ...children);
    element.style.width = `calc(var(--h) * ${String(pictureWidth)})`;
    return element;
  }
  function hung(story: BuiltStory, area: PathArea, className: string): HTMLElement {
    const frame = make('div', className, laterImage(pictureUrl(story.picture)));
    frame.style.cssText = areaStyle(area);
    return frame;
  }
  function stopFor(story: BuiltStory): Stop {
    const own = path.places[story.route];
    return own ? { place: own, story, element: placeElement(own) } : { place: path.plain, story, element: placeElement(path.plain, hung(story, path.plain.frame, 'path-frame')) };
  }

  const stops: Stop[] = options.stories.filter((story) => story !== waiting).slice(waiting ? 1 - PATH_STORIES : -PATH_STORIES).map(stopFor);
  const curtain = make('div', 'path-curtain', ...['left', 'right'].map((side) => laterImage(path.curtain, `path-curtain-${side}`)));
  curtain.style.cssText = areaStyle(path.theatre.stage);
  if (waiting) stops.push({ place: path.theatre, story: waiting, element: placeElement(path.theatre, hung(waiting, path.theatre.stage, 'path-stage'), curtain) });
  else if (options.compose) stops.push({ place: path.theatre, story: null, element: placeElement(path.theatre) });
  const woods = [-3, -2, -1, 0, 1, 2].map((n) => ({ index: n < 0 ? n : stops.length + n, element: placeElement(path.wood) }));

  const stars = make('canvas', 'path-stars');
  const strips = path.strips.map((strip) => {
    const element = make('div', 'path-strip');
    return { ...strip, element };
  });
  const moon = make('canvas', 'path-moon');
  const cat = make('div', 'path-walker');
  const world = make('div', 'path-world', stars, ...strips.filter(({ speed }) => speed <= 1).map(({ element }) => element), moon,
    ...[...woods.slice(0, 3), ...stops, ...woods.slice(3)].map(({ element }) => element), cat, ...strips.filter(({ speed }) => speed > 1).map(({ element }) => element));
  world.setAttribute('aria-hidden', 'true');

  // The browser's own scrolling moves the path: a finger's momentum and the snap are its.
  const track = make('div', 'path-track', ...stops.map(() => make('i', '')));
  const walk = make('div', 'path-walk', track);
  walk.tabIndex = 0;
  walk.setAttribute('role', 'group');
  walk.dataset.i18nAria = 'pathLabel';
  const moonButton = make('button', 'path-moon-button');
  moonButton.type = 'button';
  moonButton.dataset.i18nAria = 'pathMoon';
  moonButton.hidden = path.moon.says === null;
  const says = make('p', 'path-says');
  says.setAttribute('role', 'status');
  says.lang = 'et';
  const title = make('h1', 'path-title');
  title.setAttribute('aria-live', 'polite');
  const actions = createActions(text, make('a'));
  const action = actions.listen;
  action.classList.add('path-action');
  const seen = make('p', 'path-seen');
  const showSeen = seenMark(seen, text);
  const language = make('p', 'path-language');
  const list = make('a', 'path-list');
  list.href = base + viewPath('library');
  list.dataset.i18n = 'pathList';
  const place = make('div', 'path-here', title, seen, actions.box, language);
  const sheet = make('div', 'path-sheet', place, list);
  const tagline = make('p', 'path-tagline');
  tagline.dataset.i18n = 'tagline';
  // Where the next place is off the screen, its story looks in at the edge, and a tap walks there.
  const peeks = ([-1, 1] as const).map((by) => {
    const button = make('button', `path-peek path-peek-${by < 0 ? 'before' : 'after'}`);
    button.type = 'button';
    button.addEventListener('click', () => { goTo(here + by); });
    const image = make('img');
    // Not fetched where the screen shows no peeks.
    image.loading = 'lazy';
    image.alt = '';
    button.append(image);
    return { by, button, image };
  });
  sheet.append(...peeks.map(({ button }) => button));
  root.append(tagline, world, walk, moonButton, says, sheet);

  let width = 0;
  let height = 0;
  let headerBottom = 0;
  let step = 1;
  let at = 0;
  let shown = false;
  let settled = false;
  let here = -1;
  let walkedAt = 0;
  let walked = 0;
  let walkerX = 0;
  let facing = 1;
  let restFrame = 0;
  let frame = 0;
  /** The walk under way, by its number, and how many there have been. */
  let trip = 0;
  let trips = 0;
  let blinking: ReturnType<typeof setInterval> | undefined;

  const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
  const move = (element: HTMLElement, x: number, y = 0, more = '') => { element.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)${more}`; };

  /** The path's height `x` shares from a place's middle, read from that place's own line. */
  function groundAt(position: number): number {
    const index = clamp(Math.round(position), 0, stops.length - 1);
    const { ground } = stops[index]?.place ?? path.wood;
    const along = clamp(position - index + 0.5, 0, 1) * (ground.length - 1);
    const from = Math.min(Math.floor(along), ground.length - 2);
    const a = ground[from] ?? 0;
    return a + ((ground[from + 1] ?? a) - a) * (along - from);
  }

  /** A place's pictures are fetched as it comes near. */
  const unloaded = new Set([...stops, ...woods].map(({ element }) => element));
  function load(element: HTMLElement, priority: RequestPriority = 'auto'): void {
    if (!unloaded.delete(element)) return;
    element.querySelectorAll<HTMLImageElement>('img[data-src]').forEach((image) => {
      image.fetchPriority = priority;
      image.src = image.dataset.src ?? '';
    });
  }
  // The rest once the path has been seen and nothing else waits, or a long walk would pass places
  // without their pictures.
  // Where a worker answers they cost no network, and are taken before a newer worker drops them.
  let isQuiet = false;
  function loadRest(): void {
    const kept = Boolean(navigator.serviceWorker?.controller);
    if (!isQuiet || !(shown || kept)) return;
    unloaded.forEach((element) => { load(element, 'low'); });
    if (!shown) strips.forEach(({ picture }) => { new Image().src = picture; });
    if (!moonImage.src) moonImage.src = path.moon.picture;
  }
  void options.quiet.then(() => { isQuiet = true; loadRest(); });

  function draw(): void {
    const now = performance.now();
    const x = walk.scrollLeft;
    at = step ? x / step : 0;
    const near = Math.floor(clamp(at, 0, stops.length - 1));
    const between = clamp(at - near, 0, 1);

    const reach = width / 2 + step;
    const put = (element: HTMLElement, index: number) => {
      const middle = index * step - x;
      const visible = Math.abs(middle) < reach;
      element.classList.toggle('is-away', !visible);
      if (!visible) return;
      load(element);
      move(element, width / 2 + middle - (pictureWidth * height) / 2);
    };
    stops.forEach(({ element }, index) => { put(element, index); });
    woods.forEach(({ element, index }) => { put(element, index); });
    for (const strip of strips) {
      const period = strip.width * height;
      move(strip.element, -((((x * strip.speed) % period) + period) % period));
    }

    // The moon crosses the sky as the path goes, and rests where a place has a spot for it.
    const size = path.moon.size * height;
    let moonX = width * (0.83 - 0.3 * clamp(at / Math.max(1, stops.length - 1), 0, 1));
    let moonY = Math.max(0.16 * height, headerBottom + 28);
    stops.forEach(({ place: { moon: rest } }, index) => {
      if (!rest) return;
      const pull = Math.exp(-(((at - index) * 3.6) ** 2));
      moonX += (width / 2 + (index * step - x) + rest.x * height - moonX) * pull;
      moonY += (rest.y * height - moonY) * pull;
    });
    // Clear of the line under the name, on a low screen too.
    moonY = Math.max(moonY, headerBottom + 10 + size / 2);
    move(moon, moonX - size / 2, moonY - size / 2);
    move(moonButton, moonX - 28, moonY - 28);

    // The walker stops a little aside of each place's middle.
    const from = stops[near]?.place.stand ?? 0;
    const to = stops[near + 1]?.place.stand ?? from;
    const aside = from + (to - from) * between * between * (3 - 2 * between);
    const position = at + aside / path.step;
    const moved = (position - walkerX) * path.step;
    walkerX = position;
    if (Math.abs(moved) > 0.0003) {
      walked += Math.abs(moved);
      if (Math.abs(moved) > 0.0008) facing = moved > 0 ? 1 : -1;
      walkedAt = now;
    }
    const walking = !calm.matches && now - walkedAt < 200;
    const sheetOf = walking ? walker.walk : walker.rest;
    const cell = walking ? Math.floor((walked / walker.stride) * sheetOf.frames) % sheetOf.frames : Math.min(restFrame, sheetOf.frames - 1);
    if (cat.dataset.sheet !== (walking ? 'walk' : 'rest')) {
      cat.dataset.sheet = walking ? 'walk' : 'rest';
      cat.style.backgroundImage = `url("${sheetOf.picture}")`;
      cat.style.backgroundSize = `${String(sheetOf.frames * 100)}% 100%`;
    }
    cat.style.backgroundPositionX = `${String(sheetOf.frames > 1 ? (cell / (sheetOf.frames - 1)) * 100 : 0)}%`;
    const tall = walker.size * height;
    move(cat, width / 2 + aside * height - tall * 0.48, groundAt(position) * height - tall * walker.foot, walking && facing < 0 ? ' scaleX(-1)' : '');

    const next = clamp(Math.round(at), 0, stops.length - 1);
    if (next !== here) {
      here = next;
      showHere(true);
    }
    frame = shown && (now - walkedAt < 400 || trip > 0) ? requestAnimationFrame(draw) : 0;
  }
  const kick = () => { if (shown && !frame) frame = requestAnimationFrame(draw); };

  let swap: ReturnType<typeof setTimeout> | undefined;
  /** The story the name and the button are for, which lag behind the place while they fade. */
  let named: BuiltStory | null = null;
  /** The place's name and button; they fade over while the walker is on the way. */
  function showHere(fade: boolean): void {
    clearTimeout(swap);
    if (fade && settled) {
      place.classList.add('is-changing');
      swap = setTimeout(() => { fillHere(); place.classList.remove('is-changing'); }, 140);
    } else {
      fillHere();
      place.classList.remove('is-changing');
    }
  }
  function fillHere(): void {
    const story = stops[here]?.story ?? null;
    named = story;
    const closed = story !== null && story === waiting && !curtainOpen;
    title.hidden = story === null;
    title.lang = closed ? document.documentElement.lang : 'et';
    title.textContent = closed ? text('pathNew') : (story?.title ?? '');
    showSeen(story && !closed ? options.seen(story.route) : null);
    action.classList.toggle('is-new', closed);
    if (story && !closed) actions.show(story, options.labels(story.route));
    else actions.showOne(text(closed ? 'pathOpen' : 'composeLink'));
    action.href = base + (story ? storyPath(story.route) : viewPath(options.compose ? 'compose' : 'library'));
    action.setAttribute('role', closed ? 'button' : 'link');
    // Empty in Estonian: the English page says before Play that the story is not in English.
    language.textContent = story?.audio && !closed ? text('pathLanguage') : '';
    language.hidden = !language.textContent;
    for (const { by, button, image } of peeks) {
      const beside = stops[here + by]?.story ?? null;
      if (!beside && document.activeElement === button) action.focus({ preventScroll: true });
      button.hidden = beside === null;
      if (!beside) continue;
      // The new story keeps its secret: its curtain looks in, not its picture.
      const secret = beside === waiting && !curtainOpen;
      const picture = secret ? path.curtain : pictureUrl(beside.picture);
      if (image.getAttribute('src') !== picture) image.src = picture;
      button.lang = secret ? document.documentElement.lang : 'et';
      button.setAttribute('aria-label', secret ? text('pathNew') : beside.title);
    }
  }

  action.addEventListener('click', (event) => {
    const story = named;
    if (!story) return;
    if (story === waiting && !curtainOpen) {
      event.preventDefault();
      curtainOpen = true;
      curtain.classList.add('is-open');
      showHere(true);
      return;
    }
    if (isPlainClick(event)) options.start(story.route);
  });
  actions.watch.addEventListener('click', () => { if (named) options.watch(named.route); });

  /** Walks to a place at the walker's own pace; a finger on the path takes over at once. */
  function goTo(index: number): void {
    const target = clamp(index, 0, stops.length - 1) * step;
    const start = walk.scrollLeft;
    trips += 1;
    const mine = trips;
    trip = mine;
    if (calm.matches || Math.abs(target - start) < 2) {
      stay();
      walk.scrollLeft = target;
      kick();
      return;
    }
    const took = Math.min(2600, 700 + (Math.abs(target - start) / step) * 700);
    const began = performance.now();
    walk.style.scrollSnapType = 'none';
    const go = () => {
      if (trip !== mine) return;
      const part = Math.min(1, (performance.now() - began) / took);
      walk.scrollLeft = start + (target - start) * (part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2);
      if (part < 1) requestAnimationFrame(go);
      else stay();
    };
    go();
    kick();
  }
  function stay(): void {
    trip = 0;
    walk.style.scrollSnapType = '';
  }

  walk.addEventListener('scroll', kick, { passive: true });
  walk.addEventListener('touchstart', stay, { passive: true });
  walk.addEventListener('keydown', (event) => {
    const by = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[event.key];
    if (!by) return;
    event.preventDefault();
    goTo(here + by);
  });
  // A wheel turns the path one place at a time; a mouse drags it, and a tap walks there.
  let turned = 0;
  walk.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    if (event.timeStamp - turned < 450 || Math.abs(event.deltaY) < 6) return;
    turned = event.timeStamp;
    goTo(here + Math.sign(event.deltaY));
  }, { passive: false });
  let drag: { x: number; from: number; far: boolean } | null = null;
  let dragged = false;
  walk.addEventListener('pointerdown', (event) => {
    dragged = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    stay();
    drag = { x: event.clientX, from: walk.scrollLeft, far: false };
    walk.setPointerCapture(event.pointerId);
  });
  walk.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const by = event.clientX - drag.x;
    if (Math.abs(by) > 6 && !drag.far) {
      drag.far = true;
      walk.style.scrollSnapType = 'none';
    }
    if (drag.far) walk.scrollLeft = drag.from - by;
  });
  const drop = () => {
    if (drag?.far) {
      dragged = true;
      goTo(Math.round(walk.scrollLeft / step + Math.sign(walk.scrollLeft - drag.from) * 0.25));
    }
    drag = null;
  };
  walk.addEventListener('pointerup', drop);
  walk.addEventListener('pointercancel', drop);
  walk.addEventListener('click', (event) => {
    if (dragged) return;
    const box = walk.getBoundingClientRect();
    const index = Math.round((walk.scrollLeft + event.clientX - box.left - width / 2) / step);
    if (index !== here) goTo(index);
    else blink();
  });

  let hush: ReturnType<typeof setTimeout> | undefined;
  moonButton.addEventListener('click', () => {
    says.textContent = path.moon.says?.[phaseName(moonPhase(Date.now()))] ?? '';
    says.classList.add('is-shown');
    clearTimeout(hush);
    hush = setTimeout(() => { says.classList.remove('is-shown'); }, 3600);
  });

  function blink(): void {
    if (calm.matches || restFrame > 0 || performance.now() - walkedAt < 900) return;
    const last = walker.rest.frames - 1;
    const frames = [...Array.from({ length: last }, (_, i) => i + 1), last, last, ...Array.from({ length: last }, (_, i) => last - 1 - i)];
    const next = () => {
      restFrame = frames.shift() ?? 0;
      kick();
      if (frames.length) setTimeout(next, 110);
    };
    next();
  }

  const moonImage = new Image();
  function drawMoon(): void {
    const g = moon.getContext('2d');
    const side = Math.round(path.moon.size * height * Math.min(3, window.devicePixelRatio || 1));
    if (!g || !side || !moonImage.complete || !moonImage.naturalWidth) return;
    moon.width = side;
    moon.height = side;
    g.globalAlpha = 0.16;
    g.drawImage(moonImage, 0, 0, side, side);
    g.globalAlpha = 1;
    g.clip(new Path2D(litPath(moonPhase(Date.now()), side / 2, side * 0.455)));
    g.drawImage(moonImage, 0, 0, side, side);
  }
  moonImage.addEventListener('load', drawMoon);

  function drawStars(): void {
    const g = stars.getContext('2d');
    if (!g) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    stars.width = width * scale;
    stars.height = height * 0.66 * scale;
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#fff6df';
    for (let i = 0; i < Math.min(260, (width * height) / 3400); i += 1) {
      g.globalAlpha = 0.25 + 0.7 * random();
      g.beginPath();
      g.arc(random() * stars.width, random() ** 1.35 * stars.height * 0.95, (0.5 + random() * 1.1) * scale, 0, 7);
      g.fill();
    }
  }

  function measure(): void {
    if (!root.clientHeight || (root.clientWidth === width && root.clientHeight === height)) return;
    const stood = settled ? here : null;
    width = root.clientWidth;
    height = root.clientHeight;
    step = path.step * height;
    // The middle 8 of a place's 10 parts are its own; nearer than that, nothing of the next one shows.
    root.toggleAttribute('data-narrow', width / 2 < step - pictureWidth * height * 0.4);
    root.style.setProperty('--h', `${String(height)}px`);
    for (const strip of strips) {
      strip.element.style.width = `${String(Math.ceil(width + strip.width * height))}px`;
      strip.element.style.backgroundSize = `${String(strip.width * height)}px 100%`;
    }
    moon.style.width = moon.style.height = `${String(path.moon.size * height)}px`;
    cat.style.width = cat.style.height = `${String(walker.size * height)}px`;
    track.style.width = `${String(width + (stops.length - 1) * step)}px`;
    [...track.children].forEach((mark, index) => { (mark as HTMLElement).style.left = `${String(width / 2 + index * step)}px`; });
    drawStars();
    drawMoon();
    if (stood !== null) {
      stay();
      walk.scrollLeft = stood * step;
    }
    walkerX = walk.scrollLeft / step;
    // Before the first look the walk is at its start, whose pictures nobody asked for.
    if (shown && settled) {
      cancelAnimationFrame(frame);
      draw();
    }
  }
  new ResizeObserver(measure).observe(root);
  // The public build's header is taller than the family's, and its line for a visitor may wrap.
  const header = document.querySelector<HTMLElement>('.site-header, .app-header');
  if (header) {
    const name = header.querySelector('[data-i18n="appName"]');
    new ResizeObserver(() => {
      if (!header.offsetHeight) return;
      if (name) root.style.setProperty('--name-left', `${String(name.getBoundingClientRect().left)}px`);
      headerBottom = header.offsetTop + header.offsetHeight;
      document.body.style.setProperty('--header-bottom', `${String(headerBottom)}px`);
      if (shown) {
        cancelAnimationFrame(frame);
        draw();
      }
    }).observe(header);
  }

  /** The first look: the story left unfinished, or a walk to the new one, or the newest. */
  function arrive(): void {
    const last = stops.findLastIndex(({ story }) => story !== null);
    const left = options.unfinished();
    const late = waiting !== null && left !== null && Date.now() - left.at > LEFT_LATELY_MS;
    const unfinished = left === null || late ? -1 : stops.findIndex(({ story }) => story?.route === left.route);
    const opens = unfinished >= 0 ? unfinished : last;
    const walksIn = waiting !== null && unfinished < 0 && opens > 0 && !calm.matches;
    walk.scrollLeft = (walksIn ? opens - 1 : opens) * step;
    walkerX = walk.scrollLeft / step;
    if (walksIn) setTimeout(() => { if (shown && trip === 0 && Math.round(at) === opens - 1) goTo(opens); }, 700);
  }

  return {
    routes: stops.flatMap(({ story }) => (story ? [story.route] : [])),
    show() {
      if (!stops.length) return;
      shown = true;
      if (!moonImage.src) moonImage.src = path.moon.picture;
      for (const { element, picture } of strips) element.style.backgroundImage = `url("${picture}")`;
      measure();
      if (!settled) arrive();
      else walk.scrollLeft = here * step;
      cancelAnimationFrame(frame);
      draw();
      settled = true;
      loadRest();
      showHere(false);
      clearInterval(blinking);
      blinking = setInterval(blink, BLINK_EVERY_MS);
    },
    hide() {
      shown = false;
      stay();
      cancelAnimationFrame(frame);
      frame = 0;
      clearInterval(blinking);
    },
    showLabels() {
      if (here >= 0) showHere(false);
    },
    opened(route) {
      const known = readKnown() ?? new Set<string>();
      if (!known.has(route)) writeKnown(known.add(route));
      if (route === waiting?.route) {
        curtainOpen = true;
        curtain.classList.add('is-open');
      }
      const index = stops.findIndex(({ story }) => story?.route === route);
      if (index < 0 || shown) return;
      here = index;
      settled = true;
    },
  };
}
