# ADR-003: The app opens on a path of stories, drawn from pictures in the content

- **Status:** Accepted (2026-12-23, first for the family build only; amended the same day: both builds, one front page; 2026-12-29: the film first, a story's end and the making-of page; what follows a film and what is seen)
- **Related:** [ADR-001](001-unejanku-app.md) (two builds, one content contract), [ADR-002](002-a-request-service-beside-the-app.md) (`compose.json`, the family-only file), [estate ADR-031](https://github.com/khelias/khe-architecture/blob/main/decisions/031-stories-public-app-private-stories-audio-outside-git.md) (points 10-13: pictures are the content repo's), [estate ADR-035](https://github.com/khelias/khe-architecture/blob/main/decisions/035-family-shell-and-design-check-with-its-exceptions.md) (points 10 and 12: the room's own look, the family build's own header)

## Context

The library is a shelf of covers. The family's children listened while the
stories were new and then left it: nothing on the shelf shows that something
has happened since yesterday. A playable sketch of a paper landscape, where
each story is a place beside a path and a new one waits behind a curtain, was
what they and their parent wanted to go on with.

## Decision

1. **The path is one more view over the same catalog.** It needs no field of a
   story and stores one thing of its own, which stories this device has known.
   Text, audio, saving, resuming and the sleep counter do not know of it, so it
   can be replaced or left out without touching them.
2. **It is the one front page of both builds, and its pictures are content**,
   in `path.json` with `path/`, which every build's content has. A build
   carries places only for the stories it holds, so the public one shows
   nothing of a story that is not published.
3. **A place is a picture of its own** whose ground meets both edges at one
   height, so places join in any order and a new story needs one new picture. A
   story without one still has a place: a plain one with its cover in a frame.
4. **It holds the latest twelve stories**; the library, one tap away at an
   address of its own, holds them all, and is where a screen reader is sent.
5. **The browser's own scrolling moves it.** The pictures follow the scroll
   position by `transform`, and only those near the screen are laid out.
6. **It opens at the story left unfinished**, else at the newest. When a new
   story waits, one left more than a day ago gives way to it.
7. **A story's film stands first**, its reading beside it: the family watches
   more than it listens. A film needs the network, so without it no button
   opens one and the reading is first. Where one place fills the screen, the
   next story's cover looks in at its edge.
8. **A story's end leads on.** Under the text stands the next story in the
   chain, round to the first, and a reading that ends with none to follow
   comes there, unless the dim has darkened the screen. A story the content
   marks `alone` is never started by the sleep counter, only by a tap.
9. **How a film is made is a page of the content**, `making.json`, as the path
   is: its words and pictures are the private repo's, the app draws them.
10. **A film's end offers the next film**, round to the first, and starts
    nothing itself: at bedtime a tap decides. The player says it has ended
    through its own messages; YouTube's script is not loaded for it.
11. **What was watched or heard to its end is marked, in this browser only.**
    Nothing is hidden or moved for it, and a film's mark outlives a later
    reading.

## Alternatives considered

- **One long picture of the whole path:** a new story means drawing it all
  again, and its width grows past what a phone can hold as one layer.
- **A 3D scene in the page:** a library and a model to load for what a dozen
  flat pictures show, and a phone's battery at bedtime.
- **The path on the family build only, the library first on the public one:**
  how it began. It kept two front pages in one code, and the public page was
  the poorer one.

## Consequences

- The private repo draws the pictures and says where things are in them; the
  app checks both at build time.
- A story chain that starts at the newest story goes on from the path's first,
  since nothing is newer.
- Closing a story or the compose view goes back to the view it was opened from,
  so each entry the app adds to the history remembers what is behind it.
