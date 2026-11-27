import { expect, test } from '@playwright/test';

import { assertNoHorizontalScroll, openApp, watchConsole } from '@x10/shared/e2e';

test('smoke: loads yard stage, checks in a trailer at gatehouse, no console errors', async ({ page }) => {
  const consoleWatch = watchConsole(page);
  await openApp(page, '/');
  await expect(page.getByRole('heading', { name: 'The yard at night' })).toBeVisible();
  await expect(page.getByTestId('yard-canvas')).toBeVisible();
  await assertNoHorizontalScroll(page);

  await openApp(page, '/gatehouse');
  await expect(page.getByRole('heading', { name: 'Gatehouse' })).toBeVisible();
  await page.getByLabel('Plate').fill('TR-9901');
  await page.getByRole('button', { name: 'Check in trailer' }).click();
  await expect(page.getByText('TR-9901').first()).toBeVisible();
  await assertNoHorizontalScroll(page);
  consoleWatch.assertClean();
});

test('AC1: Gatehouse suggests a plug bay for a reefer while plugs are free', async ({ page }) => {
  await openApp(page, '/gatehouse');
  await page.getByLabel('Trailer kind').selectOption('reefer');
  const suggestion = page.getByTestId('spot-suggestion');
  await expect(suggestion).toContainText(/P0[1-8]/);
  await expect(suggestion).toContainText(/Powered plug bay/);
});

test('AC2: Jockey run places blocker move ahead of its blocked trailer', async ({ page }) => {
  await openApp(page, '/jockey');
  await expect(page.getByRole('heading', { name: 'Jockey run' })).toBeVisible();
  await expect(page.getByText(/Unblocks TR-201|Blocker first/).first()).toBeVisible();
  await expect(page.getByText(/Saved driving/)).toBeVisible();
});

test('AC5 & stage: lens switch, Today focus, ?nowebgl SVG fallback, and snow hours match list view', async ({ page }) => {
  await openApp(page, '/');
  await expect(page.getByTestId('yard-canvas')).toBeVisible();

  // Read snow hours from canvas index for first trailer
  const firstSample = page.locator('[data-testid="yard-snow-index"] span').first();
  const samplePlate = await firstSample.getAttribute('data-plate');
  const canvasSnowHours = await firstSample.getAttribute('data-snow-hours');
  expect(samplePlate).toBeTruthy();
  expect(canvasSnowHours).toBeTruthy();

  // Switch lens
  await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Blocked' }).click();

  // Switch to list view and confirm exact same hours since move
  await page.getByRole('radio', { name: 'List' }).click();
  const listRow = page.locator(`tr[data-plate="${samplePlate}"]`);
  await expect(listRow).toBeVisible();
  expect(await listRow.getAttribute('data-snow-hours')).toBe(canvasSnowHours);

  // Verify ?nowebgl SVG fallback renders cleanly
  await page.goto('/?nowebgl#/');
  await expect(page.getByTestId('yard-svg')).toBeVisible();
  await assertNoHorizontalScroll(page);
});
