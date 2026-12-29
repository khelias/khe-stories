import type { Page } from '@playwright/test';

/** Mutes the page's audio so a test can play it. */
export async function muted(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { const audio = document.querySelector('audio'); if (audio) audio.muted = true; });
  });
}

/** Goes to this many seconds before the reading's end. */
export const seek = (page: Page, fromEnd: number) => page.evaluate(async (left) => {
  const audio = document.querySelector('audio');
  if (!audio) throw new Error('no audio');
  if (!Number.isFinite(audio.duration)) await new Promise((resolve) => audio.addEventListener('loadedmetadata', resolve, { once: true }));
  audio.currentTime = audio.duration - left;
}, fromEnd);
