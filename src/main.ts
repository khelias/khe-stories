import { buildName, siteLinks } from './builds.ts';
import { startCompose } from './compose.ts';
import type { PageContent } from './content.ts';
import { COPY, type CopyKey, type Locale } from './copy.ts';
import { startLocale } from './locale.ts';
import { COMPOSE_HASH } from './offline-names.ts';
import { startOffline } from './offline.ts';
import { need, startStories } from './stories.ts';
import { styled } from './styled.ts';

const base = import.meta.env.BASE_URL;
// The build's stories, which build/place.ts writes into the page.
const block = need<HTMLScriptElement>('#stories-content');
const build = buildName(block.dataset.build);
const { stories, compose, path, making } = JSON.parse(block.text) as PageContent;
let active: Locale = 'et';
const text = (key: CopyKey) => COPY[active][key];

const [offline] = await Promise.all([startOffline(base, build), styled()]);
const view = compose ? startCompose(compose, text) : null;
const player = startStories({ base, stories, text, offline, composeHash: view ? COMPOSE_HASH : null, onComposeLeft: () => { view?.left(); }, path, making, locale: () => active });
startLocale(siteLinks(build), (locale) => {
  active = locale;
  player.showLabels();
  view?.showLabels();
});
