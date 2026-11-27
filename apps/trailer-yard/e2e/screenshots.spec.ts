/**
 * Captures the 6 high-signal redesign screenshots into docs/redesign/.
 * Run: SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts
 */
import { test } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

async function dismissBanner(page: import('@playwright/test').Page) {
  await page.getByTestId('demo-banner').getByRole('button').first().click().catch(() => undefined);
}

test.describe('redesign screenshots', () => {
  test('desktop-light-stage', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'desktop', 'desktop screenshot only');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await openApp(page, '/');
    await dismissBanner(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/redesign/desktop-light-stage.png' });
  });

  test('desktop-dark-stage', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'desktop', 'desktop screenshot only');
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await openApp(page, '/');
    await dismissBanner(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/redesign/desktop-dark-stage.png' });
  });

  test('desktop-lens', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'desktop', 'desktop screenshot only');
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await openApp(page, '/');
    await dismissBanner(page);
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Blocked' }).click();
    await page.getByRole('button', { name: /Blocked depth-2 trailers/ }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/redesign/desktop-lens.png' });
  });

  test('desktop-tool', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'desktop', 'desktop screenshot only');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await openApp(page, '/jockey');
    await dismissBanner(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/redesign/desktop-tool.png' });
  });

  test('phone-light-stage', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'phone', 'phone screenshot only');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await openApp(page, '/');
    await dismissBanner(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/redesign/phone-light-stage.png' });
  });

  test('phone-dark-stage', async ({ page }, info) => {
    test.skip(!process.env.SCREENSHOTS || info.project.name !== 'phone', 'phone screenshot only');
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await openApp(page, '/');
    await dismissBanner(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'docs/redesign/phone-dark-stage.png' });
  });
});
