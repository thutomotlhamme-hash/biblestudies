import { expect, test } from '@playwright/test';
import { assertScriptureVerbatim, openAt, readPage, showChrome } from './helpers';

const met = (ref: string) => ({ first: ref, firstAt: 0, refs: [ref] });

test('the atlas opens on one journey only, however many places the reader has met', async ({ page }) => {
  // a reader who has met places on many journeys
  await openAt(page, 'Luke.2', 1, { places: { haran: met('Gen.11.31'), egypt: met('Gen.12.10'), shechem: met('Gen.12.6'), jerusalem: met('Matt.2.1'), bethlehem: met('Matt.2.1'), nazareth: met('Matt.2.23') } });
  await readPage(page);
  await page.keyboard.press('m');
  await expect(page.getByTestId('journey-map')).toBeVisible();
  await page.getByTestId('layer-birth-luke').click();
  await page.waitForTimeout(900);
  // only the chosen journey is drawn
  await expect(page.getByTestId('route-birth-luke-1')).toHaveCount(1);
  await expect(page.locator('[data-testid^="route-"]:not([data-testid^="route-birth-luke"]):not([data-testid="route-certainty"])')).toHaveCount(0);
  await expect(page.getByTestId('layer-toggle-birth-luke')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[role="switch"][aria-checked="true"][data-testid^="layer-toggle-"]')).toHaveCount(1);
  // choosing another journey shows that one alone
  await page.getByTestId('layer-jesus').click();
  await page.waitForTimeout(900);
  await expect(page.getByTestId('route-birth-luke-1')).toHaveCount(0);
  await expect(page.locator('[role="switch"][aria-checked="true"][data-testid^="layer-toggle-"]')).toHaveCount(1);
  // a second layer is shown only when the reader switches it on
  await page.getByTestId('layer-toggle-birth-luke').click();
  await expect(page.locator('[role="switch"][aria-checked="true"][data-testid^="layer-toggle-"]')).toHaveCount(2);
});

test('Christmas: twenty-five readings, prophecies first, each opening its passage', async ({ page }) => {
  await openAt(page, 'Gen.1', 1);
  await showChrome(page);
  await page.getByTestId('open-navigator').click();
  await page.getByTestId('open-plans').click();
  const plan = page.locator('[data-plan="christmas-readings"]');
  await expect(plan.getByTestId('plan-reading')).toHaveCount(25);
  await expect(plan.getByTestId('plan-reading').first()).toContainText('A virgin shall conceive');
  await expect(plan.getByTestId('plan-reading').first()).toContainText('Matthew 1:22');
  await expect(plan).toContainText('Supplementary — not Scripture'.replace('Supplementary', 'supplementary'));
  await plan.getByTestId('plan-reading').nth(4).click(); // Micah 5:2
  await expect(page.getByTestId('reading-page')).toHaveAttribute('data-chapter', 'Mic.5');
  await expect(page.locator('[data-testid^="page-scroller"] [data-ref="Mic.5.2"]').first()).toBeVisible();
  await assertScriptureVerbatim(page);
});
