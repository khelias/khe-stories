import { wireRoomsMenu } from '@khelias/ui/back';
import { buildName, siteLinks } from './builds.ts';
import { startCompose } from './compose.ts';
import type { PageContent } from './content.ts';
import { COPY, type CopyKey, type Locale } from './copy.ts';
import { startLocale } from './locale.ts';
import { startOffline } from './offline.ts';
import { whenQuiet } from './quiet.ts';
import { need, startStories } from './stories.ts';
import { styled } from './styled.ts';

const base = import.meta.env.BASE_URL;
// The build's stories, which build/place.ts writes into the page.
const block = need<HTMLScriptElement>('#stories-content');
const build = buildName(block.dataset.build);
const { stories, compose, path, making } = JSON.parse(block.text) as PageContent;
let active: Locale = 'et';
const text = (key: CopyKey) => COPY[active][key];

wireRoomsMenu();
const quiet = whenQuiet(need<HTMLAudioElement>('[data-story-audio]'));
const [offline] = await Promise.all([startOffline(base, build, quiet), styled()]);
const view = compose ? startCompose(compose, base, text) : null;
const player = startStories({ base, stories, text, offline, quiet, compose: view, path, making, locale: () => active });
startLocale(siteLinks(build), (locale) => {
  active = locale;
  player.showLabels();
  view?.showLabels();
});
