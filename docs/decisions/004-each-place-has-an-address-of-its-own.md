# ADR-004: Each place of the app has an address and a page file of its own

- **Status:** Accepted (2026-12-29)
- **Related:** [ADR-001](001-unejanku-app.md) (two builds, no framework), [ADR-003](003-the-app-opens-on-a-path.md) (the front), [estate ADR-031](https://github.com/khelias/khe-architecture/blob/main/decisions/031-stories-public-app-private-stories-audio-outside-git.md) (points 10 and 13: the pictures), [estate ADR-041](https://github.com/khelias/khe-architecture/blob/main/decisions/041-installed-apps-stay-on-their-paths-with-a-worker-each.md) (the app's path and its worker)

## Context

Stories were told apart by a hash (`/stories/#<route>`), which no server and
no messenger sees: every shared story showed the app's own card, a search
engine found one page, and a wrong address could not be answered as wrong.

## Decision

1. **A place is a folder with a page file**, `/stories/<route>/`, written by
   `build/place.ts` from the one page. Each is the whole app with a head of
   its own, so any address starts it, and nginx needs no rule for them.
2. **Within the app the address changes without a load** (`pushState`), so a
   reading plays on. `src/addresses.ts` alone turns a place into an address
   and back.
3. **Names.** The app's own pages are English words: `all`, `new`,
   `making-of`. A story's address is its route, its Estonian title without
   diacritics, and never changes once the story is public. The language is
   not in the address; `?lang` stays. A story may not have a reserved name.
   This holds for this app: khe.ee's pages have a folder per language.
4. **The hashes from before are read for good** and replaced by the address.
5. **The worker answers any known address with the front's copy** when the
   network fails, since the app reads the address. A 404 is passed on, so a
   story taken away is gone.
6. **A share picture is a JPEG of 1200 by 630** in the public content, since
   messengers read WebP unevenly. A story without one shows the app's card.

## Alternatives considered

- **One page file and a server rule** for all addresses: a chat reads the
  head without running the app, so it would need a head per address anyway.
- **A router library:** five kinds of address, and history rules of our own
  that a library would have to be bent to.

## Consequences

- Each page file repeats the catalog, some tens of KB before compression.
- A new page of the app takes a name from the stories: it goes into
  `src/addresses.ts`, where the build checks it against the routes.
- Reverting to one page would break links people have sent.
