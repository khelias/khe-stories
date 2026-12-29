import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { escapeHtml, renderSiteHeader } from '@khelias/ui/site-header';
import { renderSiteFooter } from '@khelias/ui/site-footer';
import { viewInitScript } from '@khelias/ui/view';
import { BUILDS, ORIGIN, PAPER, siteLinks } from '../src/builds.ts';
import { COPY, type CopyKey } from '../src/copy.ts';
import type { BuildName } from '../src/content.ts';
import { emptyBlock } from './content.ts';

// The public build is a product page of khe.ee in the family header and footer (estate
// ADR-035 point 11); the family build on stories.khe.ee shows only the product view, set on
// <html> (estate ADR-031), with the app's own header and footer (estate ADR-035 point 12).
const PUBLIC_URL = `${ORIGIN}${BUILDS.public.base}`;
// Cloudflare Web Analytics' site token, public by design: the beacon sends it from every page.
const ANALYTICS_TOKEN = '58734ed4ae1e4b4e8a8f8f7d50ff74f2';
const CODE_URL = 'https://github.com/khelias/khe-stories';
export const MARKERS = ['stories-head', 'site-view', 'site-header', 'library-note', 'site-footer', 'stories-content'] as const;

const et = (key: CopyKey): string => COPY.et[key];
/** The same, for an attribute value or text in the head. */
const etHtml = (key: CopyKey): string => escapeHtml(et(key));

function head(build: BuildName): string {
  const { base, frame } = BUILDS[build];
  const icons = [
    `<link rel="icon" href="${base}icon.svg" type="image/svg+xml" sizes="any">`,
    `<link rel="apple-touch-icon" href="${base}icon-180.png">`,
  ];
  if (!frame) {
    return [
      '<meta name="robots" content="noindex, nofollow">',
      ...icons,
      `<link rel="manifest" href="${base}manifest.webmanifest" crossorigin="use-credentials">`,
    ].join('\n  ');
  }
  return [
    `<link rel="canonical" href="${PUBLIC_URL}">`,
    `<link rel="alternate" hreflang="et" href="${PUBLIC_URL}?lang=et">`,
    `<link rel="alternate" hreflang="en" href="${PUBLIC_URL}?lang=en">`,
    `<link rel="alternate" hreflang="x-default" href="${PUBLIC_URL}">`,
    ...icons,
    `<link rel="manifest" href="${base}manifest.webmanifest">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${PUBLIC_URL}">`,
    '<meta property="og:site_name" content="Kaido Henrik Elias">',
    `<meta property="og:title" content="${etHtml('title')}">`,
    `<meta property="og:description" content="${etHtml('description')}">`,
    '<meta property="og:image" content="https://khe.ee/share/stories.jpg">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${etHtml('title')}">`,
    `<meta name="twitter:description" content="${etHtml('description')}">`,
    '<meta name="twitter:image" content="https://khe.ee/share/stories.jpg">',
    // The consent banner from the origin root, as every khe.ee page loads it (estate ADR-019).
    `<script vite-ignore async src="/assets/analytics-consent.js" data-analytics-token="${ANALYTICS_TOKEN}" data-analytics-privacy-url="/privacy?lang=et"></script>`,
  ].join('\n  ');
}

/** The public build's family header (estate ADR-035 point 11), with the frame and the product view. */
function header(base: string, indent: string): string {
  return renderSiteHeader({
    brand: { href: siteLinks('public').home('et'), label: et('headerHomeLanding') },
    rooms: { current: 'stories', locale: 'et' },
    context: { title: et('appName'), href: base },
    product: { root: base },
    code: { href: CODE_URL },
    locales: [
      { code: 'et', label: 'ET' },
      { code: 'en', label: 'EN' },
    ],
    activeLocale: 'et',
    languageLabel: et('headerLanguage'),
    indent,
    attrs: {
      brand: { 'data-link': 'home', 'data-i18n-aria': 'headerHomeLanding' },
      title: { 'data-i18n': 'appName' },
      switcher: { 'data-i18n-aria': 'headerLanguage' },
    },
  });
}

// The public build's header draws the same file (shell.css).
const BUNNY = readFileSync(new URL('../src/bunny.svg', import.meta.url), 'utf8').trim().replace('<svg ', '<svg aria-hidden="true" focusable="false" ');

/** The line under the list of stories: the public build says there that it is a few of them, with
 *  the way to the family's own (estate ADR-035 point 12). */
function libraryNote(build: BuildName): string {
  if (!BUILDS[build].frame) return `<p class="library-note" data-i18n="more">${etHtml('more')}</p>`;
  const family = `<a href="${escapeHtml(siteLinks(build).family('et'))}" data-i18n="familyLink" data-link="family">${etHtml('familyLink')}</a>`;
  return `<p class="library-note"><span data-i18n="someStories">${etHtml('someStories')}</span> ${family}</p>`;
}

/** The family build's own header (estate ADR-035 point 12): the bunny, the app's name, the language. */
export function renderStoriesHeader(base: string, indent: string): string {
  const lang = (code: string, label: string, pressed: boolean) =>
    `<button type="button" lang="${code}" aria-pressed="${String(pressed)}" data-lang-option="${code}">${label}</button>`;
  return [
    '<header class="app-header">',
    `  <a class="app-brand" href="${base}">${BUNNY}<span data-i18n="appName">${etHtml('appName')}</span></a>`,
    `  <div class="app-lang" role="group" aria-label="${etHtml('headerLanguage')}" data-i18n-aria="headerLanguage">${lang('et', 'ET', true)}${lang('en', 'EN', false)}</div>`,
    '</header>',
  ].map((line) => `${indent}${line}`).join('\n');
}

/** The family build's own footer (estate ADR-035 point 12): the voice credit, privacy and KHE.ee. */
export function renderStoriesFooter(build: BuildName, indent: string): string {
  const links = siteLinks(build);
  return [
    '<footer class="app-footer">',
    `  <p class="app-credit" data-i18n-html="credit">${et('credit')}</p>`,
    `  <nav class="app-links" aria-label="${etHtml('footerLinksLabel')}" data-i18n-aria="footerLinksLabel">`,
    `    <a href="${escapeHtml(links.privacy('et'))}" data-link="privacy" data-i18n="privacyLink">${etHtml('privacyLink')}</a>`,
    `    <a href="${escapeHtml(links.home('et'))}" data-link="home">KHE.ee</a>`,
    '  </nav>',
    '</footer>',
  ].map((line) => `${indent}${line}`).join('\n');
}

// The credit holds links, so the shared footer, which escapes its lines, gets a slot that the
// credit's HTML replaces once it is rendered.
const CREDIT_SLOT = 'stories-credit-slot';

function footer(build: BuildName, indent: string): string {
  const links = siteLinks(build);
  const html = renderSiteFooter({
    label: et('footerLinksLabel'),
    home: { label: 'KHE.ee', href: links.home('et'), attrs: { 'data-link': 'home' } },
    code: { label: et('codeLink'), href: CODE_URL, attrs: { 'data-i18n': 'codeLink' } },
    links: [
      { label: 'LinkedIn', href: 'https://www.linkedin.com/in/kaido-henrik-elias/', icon: 'linkedin' },
      { label: et('privacyLink'), href: links.privacy('et'), attrs: { 'data-link': 'privacy', 'data-i18n': 'privacyLink' } },
    ],
    lines: [
      { text: CREDIT_SLOT, attrs: { 'data-i18n-html': 'credit' } },
      { text: et('footer'), attrs: { 'data-i18n': 'footer' } },
    ],
    attrs: { nav: { 'data-i18n-aria': 'footerLinksLabel' } },
    indent,
  });
  if (html.split(CREDIT_SLOT).length !== 2) throw new Error('the shared footer did not render the credit slot once');
  return html.replace(CREDIT_SLOT, et('credit'));
}

function manifest(base: string): string {
  const icon = (size: number, stem = 'icon') => ({ src: `${base}${stem}-${String(size)}.png`, sizes: `${String(size)}x${String(size)}`, type: 'image/png' });
  return `${JSON.stringify(
    {
      name: et('appName'),
      short_name: et('appName'),
      description: et('description'),
      lang: 'et',
      id: base,
      start_url: base,
      scope: base,
      display: 'standalone',
      background_color: PAPER,
      theme_color: PAPER,
      icons: [icon(192), icon(512), { ...icon(512, 'icon-maskable'), purpose: 'maskable' }],
    },
    null,
    2,
  )}\n`;
}

const marker = (name: string) => new RegExp(`^([ \\t]*)<!-- ${name} -->$`, 'm');

/** The build's site files: index.html's markers filled (its head, the view script before the
 *  first stylesheet, the header and the footer), the web app manifest and, where the build
 *  is not indexed, a robots.txt. A marker left unfilled fails the build. */
export function chromePlugin(build: BuildName): Plugin {
  const { base, frame } = BUILDS[build];
  return {
    name: 'stories-chrome',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const filled = html
          .replace(/<html lang="et"/, frame ? '<html lang="et"' : '<html lang="et" data-khe-view="product"')
          .replace(marker('stories-head'), (_, indent: string) => `${indent}${head(build)}`)
          .replace(marker('site-view'), (_, indent: string) => (frame ? `${indent}<script>${viewInitScript(base)}</script>` : ''))
          .replace(marker('site-header'), (_, indent: string) => (frame ? header(base, indent) : renderStoriesHeader(base, indent)))
          .replace(marker('library-note'), (_, indent: string) => `${indent}${libraryNote(build)}`)
          .replace(marker('site-footer'), (_, indent: string) => (frame ? footer(build, indent) : renderStoriesFooter(build, indent)))
          // Empty here: build/place.ts, or the dev server, puts the stories in.
          .replace(marker('stories-content'), (_, indent: string) => indent + emptyBlock(build));
        const left = MARKERS.find((name) => filled.includes(`<!-- ${name} -->`));
        if (left) throw new Error(`index.html: the ${left} marker was not filled`);
        return filled;
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest(base) });
      if (!frame) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nDisallow: /\n' });
    },
  };
}
