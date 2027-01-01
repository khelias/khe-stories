// The Unejänku player: the library of stories behind the path (path.ts), the story page and,
// once it plays, the same page as the listening view: the picture sharp, the sentence being
// read below it, and the whole text one tap away with its paragraph lit. The stories come from the
// page's content block (docs/content.md); paragraph starts are seconds into the
// audio. The sleep counter (sleep.ts) chains the next story when one ends.
import { backCloses } from '@khelias/ui/back';
import { placeAt, placeOfHash, pathOf, storyPath, viewPath, type Place, type View } from './addresses.ts';
import { createActions, isPlainClick, seenMark, WATCH_ICON, type Labels } from './actions.ts';
import { ORIGIN } from './builds.ts';
import { drawTile, markDay, pictureImage, renderArt } from './art.ts';
import { fill as fillTemplate, type CopyKey, type Locale } from './copy.ts';
import { byTold, type BuiltStory, type Making, type Paragraph, type Story, type StoryPath } from './content.ts';
import { make } from './dom.ts';
import { timedLines, type Line } from './lines.ts';
import { litPath, moonPhase } from './moon.ts';
import type { ComposeView } from './compose.ts';
import { startEnding } from './ending.ts';
import { startFilm } from './film.ts';
import { startMaking } from './making.ts';
import { audioUrl, savedUrl } from './offline-names.ts';
import type { OfflineStore } from './offline.ts';
import { startPath } from './path.ts';
import { localPositions, nearEnd, positionFor, savePosition, SAVE_EVERY_MS } from './resume.ts';
import { markSeen, seenOf, type Seen } from './seen.ts';
import { COUNTS, DIM_SECONDS, startSleep } from './sleep.ts';

interface Card {
  readonly card: HTMLAnchorElement;
  /** The length, what is left, or where to continue. */
  readonly label: HTMLElement;
  /** Shows the tick of a story seen to its end, with its word for a screen reader. */
  readonly showSeen: (how: Seen | null) => void;
  /** The mark of a story kept on this phone. */
  readonly saved: HTMLElement;
  /** Who made a story on the children's shelf; null on the family's own. */
  readonly author: HTMLElement | null;
}

interface Item extends Card {
  readonly entry: BuiltStory;
  text: Promise<Story> | null;
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
}

export function need<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`index.html has no ${selector}`);
  return node;
}

const BOOK_ICON = '<svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5.5c3-1 5.7-.8 8 1 2.3-1.8 5-2 8-1v13c-3-1-5.7-.8-8 1-2.3-1.8-5-2-8-1zM12 6.5v13"/></svg>';
const SAVED_ICON = '<svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function span(className: string, html = ''): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  node.innerHTML = html;
  return node;
}

/** A story's cover in the library. */
function renderCard(entry: BuiltStory, base: string, text: (key: CopyKey) => string): Card {
  const card = document.createElement('a');
  card.className = 'story-card';
  card.href = base + storyPath(entry.route);
  const seen = make('span', 'story-card-seen');
  const art = make('span', 'story-card-art', renderArt(entry.picture));
  if (entry.film !== null) {
    const word = make('span');
    word.dataset.i18n = 'filmTag';
    const tag = make('span', 'story-card-film', word);
    tag.insertAdjacentHTML('afterbegin', WATCH_ICON);
    tag.dataset.watch = '';
    art.append(tag);
  }
  const body = span('story-card-body');
  const title = span('story-card-title');
  title.lang = 'et';
  title.textContent = entry.title;
  const author = entry.author === null ? null : span('story-card-author');
  const meta = span('story-card-meta');
  const length = span('story-card-length', entry.audio ? '' : BOOK_ICON);
  const label = span('');
  label.dataset.cardLength = '';
  length.append(label);
  const saved = span('story-card-saved', SAVED_ICON);
  saved.hidden = true;
  saved.dataset.cardSaved = '';
  const savedLabel = span('');
  savedLabel.dataset.i18n = 'saved';
  saved.append(savedLabel);
  meta.append(length, saved);
  body.append(...[title, author, meta].filter((node) => node !== null));
  // The picture and its marks stand above the title; the title is read first.
  card.append(body, art);
  art.append(seen);
  return { card, label, showSeen: seenMark(seen, text, 'visually-hidden'), saved, author };
}

async function loadText(entry: BuiltStory, priority: RequestPriority): Promise<Story> {
  const response = await fetch(entry.data, { priority });
  if (!response.ok) throw new Error(`${entry.data}: ${String(response.status)}`);
  return (await response.json()) as Story;
}

export interface StoriesOptions {
  readonly base: string;
  readonly stories: readonly BuiltStory[];
  readonly text: (key: CopyKey) => string;
  readonly offline: OfflineStore;
  /** The compose view in the family build, which also keeps the shelf showing; else null. */
  readonly compose: Pick<ComposeView, 'opened' | 'left'> | null;
  /** When what is out of sight may load. */
  readonly quiet: Promise<void>;
  /** The path the app opens on; the library has an address of its own. */
  readonly path: StoryPath;
  /** The page on how a film is made, or null in a build whose content has none. */
  readonly making: Making | null;
  readonly locale: () => Locale;
}

export interface Stories {
  /** Labels in the current language, after a switch. */
  readonly showLabels: () => void;
}

export function startStories({ base, stories: entries, text, offline, compose, quiet, path, making, locale }: StoriesOptions): Stories {
  const body = document.body;
  const audio = need<HTMLAudioElement>('[data-story-audio]');
  const seek = need<HTMLInputElement>('[data-player-seek]');
  const fill = need<HTMLElement>('[data-player-fill]');
  const elapsed = need<HTMLElement>('[data-player-elapsed]');
  const left = need<HTMLElement>('[data-player-left]');
  const playButtons = document.querySelectorAll<HTMLButtonElement>('[data-player-play]');
  const tile = need<HTMLElement>('[data-player-tile]');
  const picture = need<HTMLElement>('[data-story-picture]');
  const textBox = need<HTMLElement>('[data-story-text]');
  const noReading = need<HTMLElement>('[data-story-no-reading]');
  const storyActions = createActions(text, make('button'));
  storyActions.listen.type = 'button';
  storyActions.listen.dataset.storyPlay = '';
  need('[data-story-actions]').append(storyActions.box);
  const saveBox = need<HTMLElement>('[data-story-save]');
  const saveButton = need<HTMLButtonElement>('[data-save-button]');
  const saveLabel = need<HTMLElement>('[data-save-label]');
  const saveError = need<HTMLElement>('[data-save-error]');
  const higgsCredit = need<HTMLElement>('[data-story-higgs]');
  const list = need<HTMLElement>('[data-cards]');
  const shelf = need<HTMLElement>('[data-shelf]');
  const shelfList = need<HTMLElement>('[data-shelf-cards]');
  const mini = need<HTMLElement>('[data-mini]');
  const miniLink = need<HTMLAnchorElement>('[data-mini-link]');
  const miniArt = need<HTMLElement>('[data-mini-art]');
  const miniTime = need<HTMLElement>('[data-mini-time]');
  const sheet = need<HTMLDialogElement>('[data-sleep-sheet]');
  const dimSwitch = need<HTMLButtonElement>('[data-sleep-dim]');
  const dim = need<HTMLElement>('[data-dim]');
  const lineBox = need<HTMLElement>('[data-story-line]');
  const wholeButton = need<HTMLButtonElement>('[data-whole-button]');
  const story = need<HTMLElement>('.story');
  const film = startFilm({
    text,
    next: (shown) => {
      const films = chain.map(({ entry }) => entry).filter((entry) => entry.film !== null);
      const next = films[(films.indexOf(shown) + 1) % films.length];
      return next === shown ? null : next ?? null;
    },
    // A story whose film was seen is new no longer.
    onOpen: ({ route }) => { pathView.opened(route); },
    onSeen: ({ route }) => { markSeen(route, 'film'); showLabels(); },
    beforeOpen: () => { audio.pause(); }, onNetwork: () => { handOnFocus(here().view); },
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = startSleep();
  // A refused play() (no AAC support, or a pause right after) leaves the button on play, as
  // the pause event never came; nothing else to do.
  const play = () => { audio.play().catch(() => {}); };

  if (!entries.length) throw new Error('the build holds no story');
  // Library order: the family's stories, then the children's shelf, as the page shows them.
  const ordered = [...entries.filter((entry) => entry.author === null), ...entries.filter((entry) => entry.author !== null)];
  const told = byTold(ordered);
  const items: Item[] = ordered.map((entry) => ({ ...renderCard(entry, base, text), entry, text: null }));
  // Every text ahead of a tap, a few KB each, but not ahead of what was asked for.
  // A failed load is forgotten, so that the next opening asks again.
  const textOf = (item: Item, priority: RequestPriority = 'auto') =>
    (item.text ??= loadText(item.entry, priority).catch((error: unknown) => { item.text = null; throw error; }));
  void quiet.then(() => { items.forEach((item) => { void textOf(item, 'low').catch(() => {}); }); });
  const itemOf = (route: string) => items.find((item) => item.entry.route === route);
  const has = ({ view, route }: Place) => (view === 'story' ? itemOf(route) !== undefined : view === 'compose' ? compose !== null : view === 'making' ? making !== null : true);
  /** The place a link leads to, or null where it leaves the app. */
  function placeOfUrl({ origin, pathname }: URL | Location): Place | null {
    if (origin !== window.location.origin || !pathname.startsWith(base)) return null;
    const place = placeAt(pathname.slice(base.length));
    return place && has(place) ? place : null;
  }
  const here = (): Place => placeOfUrl(window.location) ?? { view: 'path', route: null };
  const addressOf = (place: Place) => base + pathOf(place) + window.location.search;
  const addressOfStory = (route: string) => addressOf({ view: 'story', route });

  let open: Item | null = null;
  let duration = 0;
  let starts: number[] = [];
  let paragraphs: HTMLParagraphElement[] = [];
  let current = -1;
  let lines: Line[] = [];
  let line = -1;
  let pendingResume: number | null = null;
  let lastSaved = 0;
  let saving = false;
  let dimmed = false;

  const inStory = () => body.getAttribute('data-view') === 'story';
  /** When a change of view hides what held the focus, the new view takes it, so that a keyboard or
   *  a screen reader goes on from there and not from the top of the page. */
  function handOnFocus(view: View, to?: string): void {
    const held = document.activeElement;
    if (!held || held === body || held.getClientRects().length) return;
    const heir: Record<View, string> = { path: '.path-action', library: '#series-title', making: '#making-title', compose: '#compose-title', story: body.hasAttribute('data-listening') ? '.dock-play' : '#story-title' };
    document.querySelector<HTMLElement>(to ?? heir[view])?.focus({ preventScroll: true });
  }
  const resumeLabel = (t: number) => fillTemplate(text('resume'), { t: clock(t) });
  const minutes = (key: CopyKey, seconds: number) => fillTemplate(text(key), { n: Math.max(1, Math.round(seconds / 60)) });
  const resumeAt = ({ entry }: Item) => (entry.duration === null ? null : positionFor(localPositions.read(entry.route), entry.duration));

  function labels(route: string): Labels {
    const item = itemOf(route);
    if (!item || item.entry.duration === null) return { action: text('readOnly'), length: '', resumes: false };
    // The open story's own player knows better than what was stored.
    const live = item === open && body.hasAttribute('data-started') && !audio.ended;
    if (live && !audio.paused) return { action: text('playing'), length: '', resumes: false, playing: true };
    const at = live ? audio.currentTime : resumeAt(item)?.t ?? null;
    return at !== null
      ? { action: text('listenOn'), length: minutes('minutesLeft', item.entry.duration - at), resumes: true }
      : { action: text('listen'), length: minutes('minutesShort', item.entry.duration), resumes: false };
  }

  const pathRoot = document.createElement('section');
  pathRoot.className = 'path';
  need('.stories-app').append(pathRoot);
  const pathView = startPath(pathRoot, {
    path, stories: told, text, base, quiet, compose: compose !== null,
    unfinished: () => {
      const left = items.flatMap((item) => { const position = resumeAt(item); return position ? [{ route: item.entry.route, at: position.at }] : []; });
      return left.sort((a, b) => b.at - a.at)[0] ?? null;
    },
    labels, watch, seen: seenOf,
    start: (route) => { start(route); },
  });
  /** Opens a story and plays it, inside the tap, which iOS asks for. `inPlace` puts it where the
   *  open story is, so that closing goes back to where the first one was opened. */
  function start(route: string, inPlace = false): void {
    const item = itemOf(route);
    if (!item) return;
    openStory(item);
    if (inPlace) {
      window.history.replaceState(window.history.state, '', addressOfStory(route));
      showView();
    }
    if (item.entry.audio) play();
  }
  /** Opens a film from outside its story's page. */
  function watch(route: string): void {
    const entry = itemOf(route)?.entry;
    if (entry) film.open(entry);
  }
  const ending = startEnding(need('[data-ending]'), {
    base, text, labels, watch, making: making !== null,
    start: (route) => { start(route, true); },
  });
  const showMaking = making && startMaking(need('[data-making]'), { making, films: [...told].reverse().filter((entry) => entry.film !== null), text, locale, watch });
  const makingLink = need<HTMLAnchorElement>('[data-making-link]');
  makingLink.hidden = !making;
  makingLink.href = base + viewPath('making');
  // What plays after what: the older stories not on the path as they were told, then its places.
  const chain = [...told.map(({ route }) => route).filter((route) => !pathView.routes.includes(route)), ...pathView.routes].flatMap((route) => itemOf(route) ?? []);

  for (const { entry, card } of items) (entry.author === null ? list : shelfList).append(card);
  shelf.hidden = !shelfList.childElementCount && compose === null;

  function showCard(item: Item): void {
    const { entry } = item;
    const position = resumeAt(item);
    item.label.textContent = entry.audio === null || entry.duration === null ? text('readOnly') : position ? resumeLabel(position.t) : minutes('minutesShort', entry.duration);
    item.showSeen(seenOf(entry.route));
    item.saved.hidden = !(entry.audio && offline.isSaved(entry.audio));
    if (item.author && entry.author !== null) item.author.textContent = fillTemplate(text('author'), { name: entry.author });
  }

  function showSave(): void {
    const sha = open?.entry.audio ?? null;
    saveBox.hidden = sha === null || !offline.available;
    if (sha === null) return;
    const isSaved = offline.isSaved(sha);
    // A toggle keeps one name; pressed says whether the story is on the phone.
    saveButton.setAttribute('aria-pressed', String(isSaved));
    saveButton.setAttribute('aria-label', text(saving ? 'saving' : 'save'));
    saveButton.toggleAttribute('data-saving', saving);
    saveLabel.textContent = text(saving ? 'saving' : 'save');
  }

  function showLabels(): void {
    items.forEach(showCard);
    if (open) storyActions.show(open.entry, labels(open.entry.route));
    playButtons.forEach((button) => { button.setAttribute('aria-label', text(audio.paused ? 'play' : 'pause')); });
    showSave();
    pathView.showLabels();
    ending.showLabels();
  }

  function remember(): void {
    if (!open || open.entry.audio === null || !Number.isFinite(audio.duration)) return;
    savePosition(localPositions, open.entry.route, audio.currentTime, audio.duration, Date.now());
    lastSaved = Date.now();
    if (nearEnd(audio.currentTime, audio.duration)) markSeen(open.entry.route, 'heard');
  }

  function showDim(time: number): void {
    // The last story is the last the count allows, or the library's last with audio.
    const due = sleep.settings().dim && (sleep.isLast() || !nextStory(true)) && !dimmed && duration > 0 && time >= duration - DIM_SECONDS && !audio.paused;
    if (!due || !dim.hidden) return;
    dim.hidden = false;
    // The fade runs over what is left, at most the last minute; at once under reduced motion.
    dim.style.transitionDuration = reducedMotion.matches ? '0s' : `${String(Math.max(0, duration - time))}s`;
    requestAnimationFrame(() => { dim.classList.add('is-dark'); });
  }

  function clearDim(): void {
    dim.classList.remove('is-dark');
    dim.hidden = true;
  }

  /** Lifted by a tap, it stays away for this story; a story started by hand may dim again. */
  function resetDim(lifted: boolean): void {
    dimmed = lifted;
    clearDim();
  }

  dim.addEventListener('click', () => {
    resetDim(true);
    if (audio.ended) showEnding();
  });

  function showTime(): void {
    const time = audio.currentTime;
    seek.value = String(Math.round(time));
    seek.setAttribute('aria-valuetext', `${clock(time)} / ${clock(duration)}`);
    fill.style.transform = `scaleX(${String(duration ? Math.min(1, time / duration) : 0)})`;
    elapsed.textContent = clock(time);
    left.textContent = `−${clock(duration - time)}`;
    if (!mini.hidden) miniTime.textContent = `${clock(time)} / ${clock(duration)}`;
    showDim(time);
    showNight(time);

    if (!audio.paused && Date.now() - lastSaved >= SAVE_EVERY_MS) remember();
    if (!body.hasAttribute('data-started')) return;
    showLine(time);
    let index = 0;
    while (index + 1 < starts.length && (starts[index + 1] ?? Infinity) <= time) index += 1;
    if (index === current) return;
    current = index;
    paragraphs.forEach((paragraph, i) => { paragraph.classList.toggle('is-current', i === index); });
    if (!audio.paused && inStory()) followText('smooth');
  }

  /** Brings the paragraph being read to the middle, where the text is on the screen. */
  function followText(behavior: ScrollBehavior): void {
    if (body.hasAttribute('data-listening') && !body.hasAttribute('data-whole-text')) return;
    paragraphs[current]?.scrollIntoView({ block: body.hasAttribute('data-listening') ? 'center' : 'start', behavior: reducedMotion.matches ? 'auto' : behavior });
  }

  function showLine(time: number): void {
    const index = lines.findLastIndex(({ start }) => start <= time);
    if (index === line) return;
    line = index;
    // A new node each time, so its fade in starts again.
    const words = document.createElement('span');
    words.textContent = lines[index]?.text ?? '';
    lineBox.replaceChildren(words);
  }

  /** Over the story's second half the light in the picture draws in, until only the moon is left. */
  function showNight(time: number): void {
    const night = duration > 0 ? Math.min(1, Math.max(0, (time / duration - 0.5) / 0.48)) : 0;
    story.style.setProperty('--night', night.toFixed(3));
  }

  wholeButton.addEventListener('click', () => { showWholeText(!body.hasAttribute('data-whole-text')); });
  lineBox.addEventListener('click', () => { showWholeText(true); });
  function showWholeText(whole: boolean): void {
    if (whole === body.hasAttribute('data-whole-text')) return;
    body.toggleAttribute('data-whole-text', whole);
    wholeButton.setAttribute('aria-pressed', String(whole));
    if (whole) followText('auto');
    // A reading may end with another view on the screen, which stays where it is.
    else if (inStory()) window.scrollTo(0, 0);
  }

  function showDuration(): void {
    if (Number.isFinite(audio.duration) && audio.duration > 0) duration = audio.duration;
    seek.max = String(Math.ceil(duration));
    showLabels();
    showTime();
  }

  function skip(seconds: number): void {
    audio.currentTime = Math.min(Math.max(0, audio.currentTime + seconds), duration);
  }

  function showReading(available: boolean): void {
    body.toggleAttribute('data-no-audio', !available);
    noReading.hidden = available;
  }

  function showMini(): void {
    mini.hidden = !(open && body.hasAttribute('data-started') && !inStory());
    if (!mini.hidden) miniTime.textContent = `${clock(audio.currentTime)} / ${clock(duration)}`;
  }

  /** The next story that has audio, after the open one; at the path's end the first on it.
   *  By itself no story marked `alone` starts; a tap reaches it. */
  function nextStory(byItself = false): Item | null {
    const at = open ? chain.indexOf(open) : -1;
    const round = chain.filter((item) => item !== open && pathView.routes.includes(item.entry.route));
    return [...chain.slice(at + 1), ...round].find(({ entry }) => entry.audio !== null && !(byItself && entry.alone)) ?? null;
  }

  /** Leaves the listening view for the story's page; false where that was not on the screen. */
  function stopListening(): boolean {
    if (!body.hasAttribute('data-listening')) return false;
    showWholeText(false);
    body.removeAttribute('data-listening');
    return inStory();
  }

  /** The reading is over and none follows: the listening view gives way to the story's end. */
  function showEnding(): void {
    if (!stopListening()) return;
    ending.bring();
    handOnFocus('story', '#ending-title');
  }

  audio.addEventListener('play', () => {
    offline.hold();
    body.setAttribute('data-started', '');
    body.setAttribute('data-playing', '');
    if (inStory()) {
      body.setAttribute('data-listening', '');
      handOnFocus('story');
    }
    showLabels();
    showTime();
    showMini();
  });
  audio.addEventListener('pause', () => {
    body.removeAttribute('data-playing');
    remember();
    showLabels();
  });
  audio.addEventListener('ended', () => {
    if (open) {
      localPositions.clear(open.entry.route);
      markSeen(open.entry.route, 'heard');
    }
    const next = sleep.takeNext() ? nextStory(true) : null;
    if (next) return goTo(next, false);
    showLabels();
    // Under the dim the screen stays dark; the tap that lifts it shows the end.
    if (dim.hidden) showEnding();
  });
  audio.addEventListener('timeupdate', showTime);
  audio.addEventListener('loadedmetadata', () => {
    if (pendingResume !== null && audio.currentTime < 1) audio.currentTime = pendingResume;
    pendingResume = null;
    showDuration();
  });
  let audioFailed = false;
  audio.addEventListener('error', () => {
    if (!open?.entry.audio) return;
    audioFailed = true;
    // Where a retry goes on from; one that never loaded still has its place waiting.
    pendingResume ??= audio.currentTime;
    showReading(false);
    // It never played, so no button may say it does.
    body.removeAttribute('data-started');
    body.removeAttribute('data-playing');
    // Nothing to listen to: the page says so and has the text.
    if (stopListening()) handOnFocus('story');
    showLabels();
    showMini();
  });
  window.addEventListener('pagehide', remember);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') remember();
  });

  /** Goes on to `next` from inside a media event, from its start: synchronously, with no
   *  await, since iOS lets the same <audio> go on only from the event's own task. */
  function goTo(next: Item, byHand: boolean): void {
    openStory(next, true);
    if (byHand) sleep.restart();
    if (inStory()) window.history.replaceState(window.history.state, '', addressOfStory(next.entry.route));
    showTitle();
    pathView.opened(next.entry.route);
    play();
  }

  playButtons.forEach((button) => {
    button.addEventListener('click', () => { if (audio.paused) play(); else audio.pause(); });
  });
  storyActions.listen.addEventListener('click', play);
  storyActions.watch.addEventListener('click', () => { if (open) film.open(open.entry); });
  document.querySelectorAll('[data-player-skip]').forEach((button) => {
    button.addEventListener('click', () => { skip(Number(button.getAttribute('data-player-skip'))); });
  });
  seek.addEventListener('input', () => { audio.currentTime = Number(seek.value); });

  saveButton.addEventListener('click', () => {
    const sha = open?.entry.audio;
    if (!sha || saving) return;
    saving = true;
    saveError.hidden = true;
    showSave();
    const done = offline.isSaved(sha) ? offline.remove(sha) : offline.save(sha);
    done
      .catch(() => { saveError.hidden = false; })
      .finally(() => {
        saving = false;
        showLabels();
      });
  });

  function showSheet(): void {
    const { count, dim: dims } = sleep.settings();
    sheet.querySelectorAll('[data-sleep-count]').forEach((option) => {
      option.setAttribute('aria-checked', String(option.getAttribute('data-sleep-count') === String(count)));
    });
    dimSwitch.setAttribute('aria-checked', String(dims));
  }
  need<HTMLButtonElement>('[data-sleep-open]').addEventListener('click', () => {
    showSheet();
    sheet.showModal();
  });
  sheet.querySelectorAll('[data-sleep-count]').forEach((option) => {
    option.addEventListener('click', () => {
      const count = COUNTS.find((n) => String(n) === option.getAttribute('data-sleep-count'));
      if (count) sleep.choose({ ...sleep.settings(), count });
      showSheet();
    });
  });
  dimSwitch.addEventListener('click', () => {
    sleep.choose({ ...sleep.settings(), dim: !sleep.settings().dim });
    if (!sleep.settings().dim) clearDim();
    showSheet();
  });
  // A tap on the backdrop, outside the sheet's box, closes it.
  sheet.addEventListener('click', (event) => {
    const box = sheet.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) sheet.close();
  });
  backCloses(sheet);
  // "Back" leads to the address from before the sheet, and the reading may have gone on to the next story since.
  sheet.addEventListener('close', () => {
    if (open && inStory()) window.history.replaceState(window.history.state, '', addressOfStory(open.entry.route));
  });

  function showText(item: Item, story: Story): void {
    if (open !== item) return;
    starts = story.paragraphs.map(({ start }: Paragraph) => start ?? 0);
    paragraphs = story.paragraphs.map(({ text: words, start }: Paragraph) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = words;
      if (start !== null && item.entry.audio) {
        paragraph.addEventListener('click', () => {
          audio.currentTime = start;
          if (audio.paused) play();
        });
      }
      return paragraph;
    });
    textBox.replaceChildren(...paragraphs);
    current = -1;
    lines = item.entry.duration === null ? [] : timedLines(item.entry.title, story.paragraphs, item.entry.duration);
    line = -1;
    showTime();
  }

  let textFailed = false;
  function showTextOf(item: Item): void {
    textFailed = false;
    textOf(item).then(
      (story) => { showText(item, story); },
      () => {
        if (open !== item) return;
        textFailed = true;
        const failed = document.createElement('p');
        failed.className = 'story-text-failed';
        failed.textContent = text('textFailed');
        textBox.replaceChildren(failed);
        const words = document.createElement('span');
        words.textContent = text('textFailed');
        lineBox.replaceChildren(words);
      },
    );
  }

  function retryText(): void {
    if (!open || !textFailed) return;
    textBox.replaceChildren();
    lineBox.replaceChildren();
    showTextOf(open);
  }

  function loadAudio(sha: string): void {
    audioFailed = false;
    showReading(true);
    audio.src = offline.playsSaved(sha) ? savedUrl(base, sha) : audioUrl(base, sha);
  }

  function retry(): void {
    retryText();
    if (!open?.entry.audio || !audioFailed) return;
    // One that had not begun starts where the listener once left it.
    pendingResume ||= positionFor(localPositions.read(open.entry.route), open.entry.duration)?.t ?? null;
    loadAudio(open.entry.audio);
    showLabels();
  }
  window.addEventListener('online', retry);

  // Synchronous, so a tap or a story's end that opens a story can start it in the same task
  // (iOS). A chained story starts from its beginning, not where it was left.
  function openStory(item: Item, chained = false): void {
    if (item === open) {
      retry();
      return;
    }
    remember();
    open = item;
    audio.pause();
    const { entry } = item;
    if (entry.audio) {
      loadAudio(entry.audio);
      pendingResume = chained ? null : positionFor(localPositions.read(entry.route), entry.duration)?.t ?? null;
    } else {
      audioFailed = false;
      showReading(false);
      audio.removeAttribute('src');
      audio.load();
      pendingResume = null;
    }
    duration = entry.duration ?? 0;
    textBox.replaceChildren();
    paragraphs = [];
    starts = [];
    lines = [];
    line = -1;
    lineBox.replaceChildren();
    showTextOf(item);
    body.removeAttribute('data-started');
    body.removeAttribute('data-playing');
    if (!chained) {
      body.removeAttribute('data-listening');
      showWholeText(false);
    }
    saveError.hidden = true;
    // Opened by hand, the sleep count starts again with this story; a pause keeps it.
    if (!chained) {
      sleep.restart();
      resetDim(false);
    }
    document.querySelectorAll('[data-story-title]').forEach((node) => { node.textContent = entry.title; });
    items.forEach(({ card }) => { card.setAttribute('aria-current', String(card === item.card)); });
    const scene = pictureImage(entry.picture);
    picture.replaceChildren(scene);
    markDay(picture, scene);
    drawTile(tile, entry.picture);
    drawTile(miniArt, entry.picture);
    film.show(entry);
    ending.offer(nextStory()?.entry ?? null);
    higgsCredit.hidden = entry.voice !== 'higgs';
    miniLink.href = base + storyPath(entry.route);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: entry.title,
        artist: 'Jänkujutud',
        album: 'Unejänku',
        artwork: [{ src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png' }],
      });
    }
    showDuration();
    showMini();
  }

  // Safari: a story plays on with the ringer switched to silent, as a media app's would.
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'playback';

  if ('mediaSession' in navigator) {
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', play],
      ['pause', () => { audio.pause(); }],
      ['seekbackward', (details) => { skip(-(details.seekOffset ?? 15)); }],
      ['seekforward', (details) => { skip(details.seekOffset ?? 15); }],
      ['seekto', (details) => { if (details.seekTime !== undefined) audio.currentTime = details.seekTime; }],
      ['nexttrack', () => {
        const next = nextStory();
        if (next) goTo(next, true);
      }],
    ];
    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // A browser that does not know the action throws; the others still work.
      }
    }
  }

  // One view at a time: what stands at the address (addresses.ts).
  // Where that is no story, the open one stays in the player, and none is loaded for the front.
  // Each entry the app adds to the history remembers the query of the one behind it. Closing
  // goes back through history only while that is unchanged: a language switch in between
  // rewrites ?lang in place, and the entry behind holds the old language.
  const behind = () => (window.history.state as { behind?: string } | null)?.behind ?? null;
  const stamp = (query: string | null) => { window.history.replaceState({ behind: query }, ''); };
  /** A link from before the addresses keeps its place in the history. */
  function readOldHash(): void {
    const place = placeOfHash(window.location.hash);
    if (place && has(place)) window.history.replaceState(window.history.state, '', addressOf(place));
  }
  /** Says in the head what is shown: the title for the history and a bookmark, the address for what
   *  a phone shares. */
  function showTitle(): void {
    const { view, route } = here();
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = ORIGIN + base + pathOf(here());
    const name = view === 'story' ? itemOf(route)?.entry.title : view === 'path' ? null : text(({ library: 'pathList', making: 'making', compose: 'composeTitle' } as const)[view]);
    document.title = name ? `${name} - ${text('title')}` : text('title');
  }
  let shownView: string | null = null;
  function showView(): void {
    if (window.history.state === null) stamp(window.location.search);
    readOldHash();
    const place = here();
    const { view, route } = place;
    const item = route === null ? undefined : itemOf(route);
    if (item) openStory(item);
    showTitle();
    // A step back of several at once leaves the film too.
    film.close();
    // Another story is another page, read from its top.
    const page = pathOf(place);
    if (shownView !== page) {
      if (view === 'compose') compose?.opened();
      else compose?.left();
      shownView = page;
      body.setAttribute('data-view', view);
      if (view === 'making') showMaking?.();
      window.scrollTo(0, 0);
      if (view === 'path') pathView.show();
      else pathView.hide();
    }
    if (item) pathView.opened(item.entry.route);
    if (view === 'library' || view === 'path') showLabels();
    showMini();
    handOnFocus(view);
  }
  items.forEach((item) => {
    item.card.addEventListener('click', (event) => {
      if (isPlainClick(event)) openStory(item);
    });
  });
  document.querySelectorAll<HTMLAnchorElement>('[data-story-close]').forEach((link) => {
    link.href = base;
    link.addEventListener('click', (event) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      if (behind() === window.location.search) {
        window.history.back();
      } else {
        window.history.replaceState({ ...window.history.state as object, behind: null }, '', addressOf({ view: 'path', route: null }));
        showView();
      }
    });
  });
  // A link within the app changes the view without a load, so a reading plays on; the header's
  // name is one. One in the rooms menu loads, which closes the menu.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !isPlainClick(event) || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.target || link.closest('[popover]')) return;
    const place = placeOfUrl(new URL(link.href));
    if (!place) return;
    event.preventDefault();
    if (pathOf(place) === pathOf(here())) return;
    window.history.pushState({ behind: window.location.search }, '', addressOf(place));
    showView();
  });
  need<SVGPathElement>('[data-story-moon]').setAttribute('d', litPath(moonPhase(Date.now()), 50, 46));

  // The first entry has nothing of the app's behind it; a reload keeps what it had.
  if (window.history.state === null) stamp(null);
  // Going back may change ?lang as well as the hash, and then only popstate fires.
  window.addEventListener('hashchange', showView);
  window.addEventListener('popstate', showView);
  showView();
  return {
    showLabels() {
      showLabels();
      showTitle();
      if (body.getAttribute('data-view') === 'making') showMaking?.();
    },
  };
}
