import { expect, type Page } from '@playwright/test';

export async function saveStory(page: Page, url: string): Promise<void> {
  await page.goto(url);
  const button = page.locator('[data-save-button]');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

/** The page under its service worker, with nothing started. */
export async function openControlled(page: Page, path = '/stories/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}
