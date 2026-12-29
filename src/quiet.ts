// What a visitor asked for goes first: the page itself, then the sound. The worker's install and
// what lies out of sight wait for both.
const AFTER_LOAD_MS = 1500;
const LOOK_EVERY_MS = 500;
/** On a line too slow for the sound the rest still comes, or nothing would ever work offline. */
const SOUND_WAIT_MS = 30_000;

const later = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Resolves once the page has loaded and no sound is waiting for the network, or has waited long enough. */
export async function whenQuiet(audio: HTMLMediaElement): Promise<void> {
  if (document.readyState !== 'complete') await new Promise((resolve) => { window.addEventListener('load', resolve, { once: true }); });
  await later(AFTER_LOAD_MS);
  const until = performance.now() + SOUND_WAIT_MS;
  while (performance.now() < until && !audio.paused && !audio.error && audio.readyState < audio.HAVE_ENOUGH_DATA) await later(LOOK_EVERY_MS);
}
