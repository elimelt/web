import { expect, test, type Page } from '@playwright/test';
import { mockFrontendNetwork } from './fixtures.js';

function recordRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  return requests;
}

test('the first screen loads no photos, video or games', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockFrontendNetwork(page);
  const requests = recordRequests(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(requests.filter(url => /\/album\/|\.mp4|background-animation|cloth-content|three/.test(url))).toEqual([]);
});

test('a photo opens large, and the arrow keys move between photos', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  const viewer = page.locator('#viewer');
  const photos = page.locator('.photos a');
  await expect(photos).toHaveCount(9);

  await photos.first().click();
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('img')).toHaveAttribute('src', /\/album\/large\/IMG_8653\.webp$/);
  await expect(viewer.locator('p')).toHaveText('Four rats looking out of a rope basket');
  const view = page.viewportSize()!;
  const image = (await viewer.locator('img').boundingBox())!;
  expect(image.y + image.height).toBeLessThan(view.height);

  await page.keyboard.press('ArrowLeft');
  await expect(viewer.locator('video')).toHaveAttribute('src', '/assets/album/large/IMG_8913.mp4');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('img')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(photos.first()).toBeFocused();
});

test('the photos with video play while pointed at', async ({ page }) => {
  await mockFrontendNetwork(page);
  const requests = recordRequests(page);
  await page.goto('/');
  const photo = page.locator('.photos a[data-video]').first();
  await photo.scrollIntoViewIfNeeded();
  expect(requests.some(url => url.endsWith('.mp4'))).toBe(false);
  await photo.hover();
  await expect.poll(() => requests.some(url => url.endsWith('.mp4'))).toBe(true);
  await page.mouse.move(1, 1);
  await expect(photo.locator('video')).toHaveCount(0);
});

test('the dice load when asked for, and close', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockFrontendNetwork(page);
  await page.goto('/');
  await expect(page.locator('#dice-overlay')).toBeHidden();
  await page.locator('#dice-toggle').click();
  await expect(page.locator('#dice-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#dice-overlay')).toBeHidden();
});

test('the dice still roll after the introduction has been a cloth', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  const wiggle = page.locator('#about-wiggle-toggle');
  await wiggle.click();
  await expect(page.locator('#about cloth-content canvas')).toHaveCount(1);
  await wiggle.click();
  await page.locator('#dice-toggle').click();
  await expect(page.locator('#dice-overlay')).toBeVisible();
});

test('the rat leaves its place and comes back', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  const rat = page.locator('#meat-toggle');
  await rat.click();
  await expect(rat).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.rat-follower')).toHaveCount(1);
  await rat.click();
  await expect(rat).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.rat-follower')).toHaveCount(0);
});

test('the introduction turns to cloth and back', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  const toggle = page.locator('#about-wiggle-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#about canvas')).toHaveCount(1, { timeout: 15_000 });
  await toggle.click();
  await expect(page.locator('#about canvas')).toHaveCount(0);
  await expect(page.locator('#about')).toContainText('I write code professionally and for fun.');
});
