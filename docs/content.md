# The content contract

The one interface between the stories and the app. A content directory is
what `build/place.ts` adds to a build made without stories: `demo/` here, the
exports of the private stories repo in the real builds. `src/content.ts` checks
every file before anything is written, and the first problem stops it.

    <content>/
      catalog.json
      stories/<route>.json
      art/<name>.svg|webp       the pictures the catalog names
      compose.json              the family build's only: what a child picks from
      path.json                 the path the app opens on
      path/<name>.webp          the pictures path.json names
      stills/<name>.webp        the films' frames the catalog names
      share/<route>.jpg         what a chat shows beside a link to the story; optional
      making.json               the page on how a film is made; optional
      making/<name>.webp        the pictures making.json names
      audio/<sha256>.m4a        not read by the build; served beside it

## catalog.json

```json
{
  "stories": [
    {
      "route": "siil-otsis-und",
      "title": "Siil, kes otsis und",
      "told": "2026-01-10",
      "published": "2026-11-16",
      "art": "siil-otsis-und.svg",
      "duration": 98.181,
      "audio": "fe8b1fa7…",
      "author": null,
      "film": null,
      "still": null,
      "alone": false,
      "voice": null
    }
  ]
}
```

- `route`: the story's address (`/stories/siil-otsis-und/`), matching
  `^[a-z0-9-]+$`, unique, and never changed once a story is published, since
  it is in every shared link and in the listener's stored position. The app's
  own addresses (`src/addresses.ts` `RESERVED`) are refused.
- `title`: the story's title, equal to its story file's.
- `told`: `YYYY-MM-DD`, or `YYYY-<spring|summer|autumn|winter>`.
- `published`: the day the story was published, or `null`. The public build
  holds only stories with a date; the family build holds all.
- `art`: the story's picture, a file name under `art/` matching
  `^[a-z0-9-]+\.(svg|webp)$`, or absent (or `null`) to draw the app's fallback scene.
  A name that does not match, or a file that is missing or fails the picture
  rules below, fails the build.
- `duration`: seconds of audio, or `null` for a story read as text only.
- `audio`: the sha256 of the story's m4a, or `null` for text only. Both or
  neither of `duration` and `audio` are set.
- `author`: the name of the child who made the story, at most 40 characters,
  or absent (or `null`) for the family's own. A story with an author is on
  the children's shelf, "Meie enda jutud", below the family's stories, and
  its card names the author (estate
  [ADR-037](https://github.com/khelias/khe-architecture/blob/main/decisions/037-childrens-stories-are-made-by-an-unattended-job.md)).
- `film`: the id of the story's film on YouTube, eleven characters, or absent
  (or `null`) for a story without one. The story then has "Vaata filmi",
  whose tap loads YouTube's player from `www.youtube-nocookie.com`, the one
  frame the page's server must allow. Both builds show a film their content
  names, so a film that is not for everyone stays out of the public content.
- `still`: a frame of the film, a file name under `stills/` matching
  `^[a-z0-9-]+\.webp$`, or absent (or `null`); only a story with a `film` may
  have one. It stands where the app offers the story, which shows the cover
  without it.
- `alone`: `true` for a story the sleep counter never starts by itself, or
  absent (or `false`). The offer at a story's end and the lock screen's next,
  both a tap, still reach it.
- `voice`: `"higgs"` for a story read by Boson AI's Higgs Audio, whose licence
  wants that name beside the story, or absent (or `null`) for one read by
  `reader/`, which the footer credits.

The order of the list is the order of the library: the family's stories in
that order, then the children's shelf in that order.

## stories/&lt;route&gt;.json

```json
{
  "title": "Siil, kes otsis und",
  "paragraphs": [{ "text": "Sügisõhtul, kui lehed …", "start": 5.13 }]
}
```

- `paragraphs`: at least one, each with non-empty `text`.
- `start`: seconds into the audio where the paragraph is read, rising and
  within `duration`; `null` in a story without audio.

`build/place.ts` writes each story file as a hashed asset
(`assets/<route>-<hash>.json`), so a changed text is a new URL that no cache
holds, and writes the build's own `catalog.json` beside `index.html` for the
deploy and its leak check. The page itself takes the catalog from its `stories-content` block.

## art/&lt;name&gt;.webp

A raster picture, for any story (estate ADR-031 point 10). The app draws it with `<img>`
as it does an SVG, and the build writes it as a hashed asset. `checkWebp` in
`src/content.ts` reads only the header:

- At most 400 KB.
- A RIFF `WEBP` file whose RIFF size is the file's, holding exactly one
  chunk, `VP8 ` (lossy, one key frame) or `VP8L` (lossless, version 0). An
  extended file (`VP8X`, which can carry metadata, an alpha chunk or
  animation) fails.
- 600 by 800 or 1200 by 1600, read from that chunk's header: the SVG frame,
  once or twice over, with the same composition.

## compose.json

What a child picks from when she asks for a story in the family build, each
choice an id a request carries and the name it shows:

```json
{
  "cast": [{ "id": "siil", "name": "Siil" }],
  "places": [{ "id": "mets", "name": "Mets" }],
  "kinds": [{ "id": "naljakas", "name": "Naljakas jutt" }]
}
```

Each list is non-empty, each id matches `^[a-z0-9-]+$` and is unique in its
list, each name is a non-empty string. The names are the family's, so the
public build fails when its content holds the file; the private repo stages
it for the family build only.

## path.json

The path the app opens on ([ADR-003](decisions/003-the-app-opens-on-a-path.md)):
a landscape where each of the latest twelve stories, in the order of `told`,
is a place. It holds pictures and where things are in them; the stories come
from the catalog. Every build needs it. `demo/path.json` is a small whole
example.

Every length is a share of the view's height, so one number holds on every
screen, and every picture is a file name under `path/`.

| Field | What it holds |
|---|---|
| `step`, `overlap` | From one place's middle to the next one's, and how far a place's picture lies over the one before. A picture is `step + overlap` wide and 1 high, its left edge fading in over the overlap; the ground meets both edges at the same height, so any two places join. |
| `places.<route>` | A story's own place. A route the build does not hold is left out, with its picture, so the public build carries no place of a story that is not published. |
| `plain` | The place of a story without its own; `frame` is where the story's `art` hangs. |
| `theatre` | The last place: a story new to the phone waits on its `stage`, behind the curtain. With no new story it is the empty stage that leads to the compose view, and without `compose.json` it is not there. |
| `wood` | What stands before the first place and after the last. |
| `strips` | Pictures that repeat sideways, the farthest first: `picture`, `width`, and `speed` against the path's 1; one over 1 passes in front of it. |
| `curtain` | The curtain's right half; the left is the same turned over. |
| `moon` | The full disc's `picture` and `size`; the app lights tonight's part of it. `says`, optional, has a sentence for `full`, `new`, `waxing` and `waning`, in Estonian. |
| `walker` | Who walks the path: `size` of its square picture, `foot`, how far down in it the feet are, `stride`, the way one round of steps takes, and two rows of pictures, `walk` and `rest`, each a `picture` with its `frames` side by side. The first `rest` frame is the open eyes, the last the shut ones. |

A place has its `picture`; `ground`, two or more heights of the path from the
top of the view, at even steps from the place's left edge to its right;
`stand`, where the walker stops, from the place's middle; and, optionally,
`moon` with `x` from the middle and `y` from the top, where the moon rests
while the place is on the screen. `frame` and `stage` are `left`, `top`,
`width` and `height` in the picture.

A path picture passes `checkPathWebp`: at most 400 KB and 4096 pixels on a
side, one `VP8 ` or `VP8L` image, alone or in the extended form with its alpha
(`VP8X` with no flag but alpha, `ALPH`) and no other chunk, so no metadata and
no animation.

## making.json

The page on how a story becomes a film, `making-of/`, linked from a story's
end and the list. Optional: without it nothing links there. `demo/making.json`
is a small whole example. The page's heading and the films at its end are the
app's; the rest is `sections`, a non-empty list, each of any of these and at
least one besides `heading`:

| Field | What it holds |
|---|---|
| `heading` | The section's heading; absent for a picture that opens the page. |
| `paragraphs` | A list of paragraphs. |
| `pictures` | A list of `picture`, a file name under `making/`, its `alt` and, optionally, its `caption`. Two or more stand side by side on a wide screen. |
| `rows` | A list of `name` and `text`, for what it is made with. |
| `link` | An https `href` and its `text`. |

Every text is `{ "et": "…", "en": "…" }`, both non-empty.

A share picture passes `checkShareJpeg`: a JPEG of 1200 by 630, at most 300 KB,
of one image with its JFIF header at most, so no metadata. Only the public build
reads it, and names it in the head of the story's page.

A still and a making-of picture pass `checkWideWebp`: 1280 by 720, at most
200 KB, one `VP8 ` or `VP8L` chunk as a story's raster picture. The build
writes them as `assets/still-<route>-<hash>.webp` and
`assets/making-<name>-<hash>.webp`, which the worker does not keep: offline
the page shows its text, and an offer the story's cover.

## art/&lt;name&gt;.svg

A story's picture (estate
[ADR-031](https://github.com/khelias/khe-architecture/blob/main/decisions/031-stories-public-app-private-stories-audio-outside-git.md)
points 10-13):
the library cover, the story page's header and the player's tile. The app
draws it with `<img>`, never inline, and the build writes it as a hashed asset
(`assets/<name>-<hash>.svg`) beside the story's JSON, so the service worker
holds it offline. Only the pictures of the stories a build holds are in it.

The files are served from the app's own origin, where an SVG opened by
itself is a page, so `checkArt` in `src/content.ts` holds them to an
allowlist, not a ban list:

- At most 200 KB, one `<svg>` root with `viewBox="0 0 600 800"`; `xmlns`
  only on the root and only the SVG namespace.
- Elements: `svg defs g path rect circle ellipse line polyline polygon
  linearGradient radialGradient stop clipPath filter feGaussianBlur`.
- Attributes, by name: `id`, the geometry (`width height viewBox
  preserveAspectRatio transform d x y x1 y1 x2 y2 cx cy r rx ry fx fy fr
  points pathLength`), the paint (`fill fill-opacity fill-rule opacity
  stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin
  stroke-dasharray stroke-dashoffset stroke-miterlimit`), the gradients
  (`offset stop-color stop-opacity gradientUnits gradientTransform
  spreadMethod`), clipping (`clip-path clip-rule clipPathUnits`) and the blur
  (`filter filterUnits primitiveUnits stdDeviation in result edgeMode`).
- Values are numbers, colours and keywords; `url(#id)` to an id in the same
  file is the only reference, and parentheses appear otherwise only in a
  transform.
- No text, comment, DOCTYPE, entity, CDATA or processing instruction; so no
  `style`, `href`, `on*`, `script`, `foreignObject`, `image`, `use` or
  animation element.

Composition: the frame is 600 by 800, and the app crops wide frames from the
bottom (`object-position: 50% 100%`), so the subject stays between y 380 and
780.

## Audio

Audio is never bundled. Under the build's base (`/stories/` for the public
build, `/` for the family build):

- `audio/<sha256>.m4a` is the network copy. The server answers it with
  `Range`. The service worker never handles it, so audio the listener has not
  saved behaves as if there were no worker.
- `saved/<sha256>.m4a` is answered only by the service worker, from the copy
  the listener saved with "Hoia telefonis" (Cache Storage
  `unejanku-audio-<build>`, the whole file, fetched without `Range`), with
  `Range` answered by slicing it. Where the cache has no copy, the worker
  fetches `audio/` instead. Without a worker the path does not exist.
  Slicing the stored response is the only way it plays: never a `blob:` URL,
  which has regressed on iOS.
- When a new worker activates, it deletes every saved copy whose sha256 its
  build no longer holds, so a withdrawn story leaves a device at its next
  visit online.

A story whose audio is `null`, or whose audio answers an error, shows its text
with "Ettelugemist praegu ei ole".
