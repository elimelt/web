import { expect, test, type Page, type Response } from '@playwright/test';
import { liveFeatures, mockFrontendNetwork, mockHomepageNetwork } from './fixtures.js';

function captureRuntimeFailures(page: Page, origin: string) {
  const errors: string[] = [];
  const brokenScripts: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('response', (response: Response) => {
    const url = response.url();
    if (url.startsWith(origin) && /\.(?:m?js)(?:\?|$)/.test(url) && !response.ok()) {
      brokenScripts.push(`${response.status()} ${url}`);
    }
  });
  return { errors, brokenScripts };
}

test('frontend loads its compiled modules at the site root', async ({ page }) => {
  await mockFrontendNetwork(page);
  const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4173');

  await page.goto('/');
  await expect(page.locator('#about')).toBeVisible();
  await expect(page.locator('#about')).toContainText('Check out my GitHub to see some of the fun stuff.');
  if (liveFeatures) {
    await page.locator('#services').scrollIntoViewIfNeeded();
    await expect(page.locator('#services-stats')).toHaveText('0 containers');
  }

  expect(failures.brokenScripts).toEqual([]);
  expect(failures.errors).toEqual([]);
});

test('static build asks no other host for anything', async ({ page }) => {
  test.skip(liveFeatures, 'built with LIVE_FEATURES');
  const apiRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).hostname !== '127.0.0.1') apiRequests.push(request.url());
  });
  await mockFrontendNetwork(page);
  await page.goto('/');
  await page.mouse.wheel(0, 5000);
  await page.waitForLoadState('networkidle');

  await expect(page.locator('#services, #visitors, #chat')).toHaveCount(0);
  expect(apiRequests).toEqual([]);
});

test('theme preference survives a reload', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');

  await expect(page.locator('html')).not.toHaveClass(/dark-mode/);
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveClass(/dark-mode/);
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark-mode/);
});

test('theme follows the system setting until the visitor picks one', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await mockFrontendNetwork(page);
  await page.goto('/');

  await expect(page.locator('html')).toHaveClass(/dark-mode/);
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).not.toHaveClass(/dark-mode/);

  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark-mode/);
});

test('every page fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockFrontendNetwork(page);
  for (const path of ['/', '/music/', '/404.html']) {
    await page.goto(path);
    const { wide, screen } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, screen: innerWidth }));
    expect(wide, path).toBeLessThanOrEqual(screen);
    await expect(page.locator('h1')).toHaveCount(1);
  }
});

test('every job shows its logo, in the version for the theme', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  const jobs = await page.locator('#experience li').count();
  for (const theme of ['light', 'dark']) {
    const logos = page.locator('#experience .logo:visible');
    await expect(logos).toHaveCount(jobs);
    for (const logo of await logos.all()) {
      await logo.scrollIntoViewIfNeeded();
      await expect(logo).toHaveAttribute('src', theme === 'dark' ? /-dark\.\w+$/ : /\/[a-z]+\.\w+$/);
      await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    }
    if (theme === 'light') await page.locator('#theme-toggle').click();
  }
});

test('there is a dot for each note, and each section can be opened', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/');
  expect(await page.locator('.dots i').count()).toBeGreaterThan(300);
  const section = page.locator('.dots dd a').first();
  await expect(section).toHaveAttribute('href', /^https:\/\/notes\.elimelt\.com\/systems\/.+\/$/);
  await expect(section.locator('.name')).toBeHidden();
  await section.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(section.locator('.name')).toBeVisible();
});

test('an address with no page says so', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/404.html');
  await expect(page.locator('h1')).toHaveText('Page not found');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('visitor data renders on the globe and the log view is selectable', async ({ page }) => {
  test.skip(!liveFeatures, 'built without LIVE_FEATURES');
  await mockFrontendNetwork(page);
  await page.goto('/');

  await page.locator('#visitors').scrollIntoViewIfNeeded();
  await expect(page.locator('#visitor-stats')).toHaveText('1 active visitor');
  await expect(page.locator('#visitor-map-summary')).toHaveText('1 mapped visits | 0 without coordinates');
  await expect(page.locator('.world-visitor-marker')).toHaveCount(1);
  await expect(page.locator('#recent-visitor-list')).toContainText('Seattle');

  const logButton = page.locator('[data-visitor-view="list"]');
  await logButton.click();
  await expect(page.locator('#visitors')).toHaveAttribute('data-view', 'list');
  await expect(logButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-visitor-view="map"]')).toHaveAttribute('aria-pressed', 'false');
});

/** Lets a test hear the page: how loud it is now, from a tap on what goes to the speakers. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (this instanceof AudioWorkletNode) {
        const tap = new AnalyserNode(this.context, { fftSize: 8192 });
        connect.call(this, tap);
        Object.assign(window, { level: () => {
          const wave = new Float32Array(tap.fftSize);
          tap.getFloatTimeDomainData(wave);
          return Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
        } });
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  return () => page.evaluate(() => (window as unknown as { level?: () => number }).level?.() ?? 0);
}

test('the instrument plays itself, and stops', async ({ page }) => {
  await mockFrontendNetwork(page);
  const level = await listen(page);
  const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4173');
  const loaded: string[] = [];
  page.on('request', (request) => loaded.push(request.url()));
  await page.goto('/music/');
  await expect(page.locator('.move')).toHaveCount(9);
  await expect(page.locator('#chord-name')).toHaveClass(/waiting/);
  expect(loaded.filter((url) => url.includes('worklet')), 'nothing to do with sound is loaded before a press').toEqual([]);

  await page.locator('#start-btn').click();
  await expect(page.locator('#start-btn')).toHaveText('Stop');
  await expect(page.locator('#chord-name')).toHaveText('CΔ9');
  await expect(page.locator('#chord-name')).not.toHaveClass(/waiting/);
  await expect(page.locator('.white-key.active, .black-key.active')).toHaveCount(5);
  await expect(page.locator('.move.coming')).toHaveCount(1);
  await expect.poll(level).toBeGreaterThan(0.01);
  // Four seconds or so later it has moved on by itself.
  await expect(page.locator('#chord-name')).not.toHaveText('CΔ9', { timeout: 8000 });

  await page.keyboard.press('Space');
  await expect(page.locator('#start-btn')).toHaveText('Play');
  await expect.poll(level, { timeout: 15000 }).toBeLessThan(0.0005);
  expect(failures.brokenScripts).toEqual([]);
  expect(failures.errors).toEqual([]);
});

test('picking chords, by mouse or by key, plays them and keeps them', async ({ page }) => {
  await mockFrontendNetwork(page);
  const level = await listen(page);
  const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4173');
  await page.goto('/music/');

  const first = page.locator('.move').nth(1);
  const name = (await first.locator('.name').textContent())!;
  await first.click();
  await expect(page.locator('#chord-name')).toHaveText(name);
  await expect.poll(level).toBeGreaterThan(0.01);
  const second = (await page.locator('.move').nth(3).locator('.name').textContent())!;
  await page.keyboard.press('4');
  await expect(page.locator('#chord-name')).toHaveText(second);
  await expect(page.locator('.step')).toHaveText([name, second]);

  // The same chord, written for a B♭ instrument.
  expect([name, second]).toEqual(['Am9', 'Dm9']);
  await page.locator('#transpose-select').selectOption('2');
  await expect(page.locator('#chord-name')).toHaveText('Em9');
  await expect(page.locator('#staff path').first()).toBeAttached();

  await page.locator('#loop').click();
  await expect(page.locator('#loop')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#start-btn')).toHaveText('Stop');
  await page.locator('#start-btn').click();
  await page.reload();
  await expect(page.locator('.step')).toHaveText(['Bm9', 'Em9']);
  await expect(page.locator('#transpose-select')).toHaveValue('2');
  expect(failures.errors).toEqual([]);
});

test('the piano plays the key that is pressed, and names chords', async ({ page }) => {
  await mockFrontendNetwork(page);
  const level = await listen(page);
  await page.goto('/music/');
  await page.locator('[data-midi="60"]').hover({ position: { x: 6, y: 120 } });
  await page.mouse.down();
  await expect(page.locator('[data-midi="60"]')).toHaveClass(/playing/);
  await expect.poll(level).toBeGreaterThan(0.004);
  await page.mouse.up();
  await expect(page.locator('.playing')).toHaveCount(0);

  // Computer keys play notes that fit; four at once make a chord.
  for (const key of ['a', 's', 'g', 'h']) await page.keyboard.down(key);
  await expect(page.locator('#chord-name')).not.toHaveClass(/waiting/);
  for (const key of ['a', 's', 'g', 'h']) await page.keyboard.up(key);

  await page.locator('#keyboard-left').click();
  await expect(page.locator('.white-key').first()).toHaveAttribute('data-midi', '36');
});

test('a slide along the piano sounds only what fits, and a voice of the chord can be dragged', async ({ page }) => {
  await mockFrontendNetwork(page);
  await page.goto('/music/');
  await page.locator('.move').nth(1).click();
  await expect(page.locator('#chord-name')).toHaveText('Am9');
  await page.locator('#piano').scrollIntoViewIfNeeded();
  const at = async (midi: number) => {
    const box = (await page.locator(`[data-midi="${midi}"]`).boundingBox())!;
    return [box.x + 5, box.y + box.height - 8] as const;
  };

  // From D up to A: E and G fit A minor, and F, which is a semitone off, stays silent.
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver((changes) => {
      for (const { target } of changes) if ((target as Element).matches('.playing')) heard.push((target as HTMLElement).dataset.midi!);
    }).observe(document.getElementById('piano')!, { subtree: true, attributeFilter: ['class'] });
  });
  await page.mouse.move(...(await at(86)));
  await page.mouse.down();
  for (const midi of [88, 89, 91, 93]) await page.mouse.move(...(await at(midi)), { steps: 3 });
  await page.mouse.up();
  const heard = await page.evaluate(() => [...new Set((window as unknown as { heard: string[] }).heard)]);
  expect(heard).toContain('88');
  expect(heard).not.toContain('89');
  await expect(page.locator('.playing')).toHaveCount(0);

  // Pull the chord's lowest voice somewhere else: the voice goes along, and the chord has another name or none.
  const lowest = Number(await page.locator('.active').first().getAttribute('data-midi'));
  await page.mouse.move(...(await at(lowest)));
  await page.mouse.down();
  await page.mouse.move(...(await at(lowest + 1 + Number([1, 3, 6, 8, 10].includes((lowest + 1) % 12)))), { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(`[data-midi="${lowest}"]`)).not.toHaveClass(/active/);
  await expect(page.locator('.active')).toHaveCount(5);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });

  test('taps play chords and keys', async ({ page }) => {
    await mockFrontendNetwork(page);
    const level = await listen(page);
    const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4173');
    await page.goto('/music/');
    await page.locator('.move').nth(4).tap();
    await expect(page.locator('#chord-name')).toHaveText('Em7');
    await expect.poll(level).toBeGreaterThan(0.01);
    await expect(page.locator('.step')).toHaveText(['Em7']);
    await expect(page.locator('.white-key')).toHaveCount(15);
    await page.locator('[data-midi="64"]').tap({ position: { x: 8, y: 110 } });
    await expect(page.locator('.playing')).toHaveCount(0);
    await page.locator('#start-btn').tap();
    await expect(page.locator('#start-btn')).toHaveText('Stop');
    expect(failures.errors).toEqual([]);
  });
});

test('chords saved by the older page still open', async ({ page }) => {
  await mockFrontendNetwork(page);
  const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4173');
  await page.addInitScript(() => localStorage.setItem('voiceLeadingSynth_chordHistory', '[{"root":0},{"root":5}]'));
  await page.goto('/music/');
  await expect(page.locator('.step')).toHaveText(['C', 'F']);
  expect(failures.errors).toEqual([]);
});

test('standalone infrastructure homepage loads from its own server', async ({ page }) => {
  await mockHomepageNetwork(page);
  const failures = captureRuntimeFailures(page, 'http://127.0.0.1:4174');
  await page.goto('http://127.0.0.1:4174/');

  await expect(page).toHaveTitle('DevStack');
  await expect(page.locator('#service-list')).toBeVisible();
  await expect(page.locator('#health-text')).toHaveText('connected');

  expect(failures.brokenScripts).toEqual([]);
  expect(failures.errors).toEqual([]);
});
