import { expect, test } from '@playwright/test';
import { assertScriptureVerbatim, openAt, showChrome, TEXT } from './helpers';

test('South African languages are on the shelf: read isiZulu and Setswana word for word', async ({ page }) => {
  await openAt(page, 'John.3', 16);
  await showChrome(page);
  await page.getByTestId('translation-switch').click();
  await page.getByTestId('switch-translation-zul').click();
  await expect(page.locator('[data-ref="John.3.16"] [data-scripture-text]').first()).toHaveText(TEXT.zul['John.3.16'], { timeout: 15000 });
  await expect(page.locator('article[lang="zu"]').first()).toBeVisible();
  await assertScriptureVerbatim(page, '[data-testid="reading-page"]', 'zul');

  await openAt(page, 'John.3', 16, { settings: { translation: 'tsn1890' } });
  await assertScriptureVerbatim(page, '[data-testid="reading-page"]', 'tsn1890');
});

test('more languages: add one to the shelf, read it, and keep it on the device', async ({ page }) => {
  await openAt(page, 'John.3', 16);
  await showChrome(page);
  await page.getByTestId('translation-switch').click();
  // not on the shelf until added
  await expect(page.getByTestId('switch-translation-sna')).toHaveCount(0);
  await page.getByTestId('open-languages').click();
  const sheet = page.getByTestId('languages-sheet');
  await expect(sheet).toContainText('South African languages');
  await expect(sheet).toContainText('Sesotho, Sepedi');
  await sheet.getByTestId('add-sna').click();
  await expect(sheet.getByTestId('add-sna')).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByTestId('download-sna').click();
  await expect(sheet.getByTestId('download-sna')).toHaveText(/On this device ✓/, { timeout: 30000 });
  await sheet.getByTestId('read-sna').click();
  await expect(page.locator('[data-ref="John.3.16"] [data-scripture-text]').first()).toHaveText(TEXT.sna['John.3.16'], { timeout: 15000 });
  await assertScriptureVerbatim(page, '[data-testid="reading-page"]', 'sna');
  // now on the shelf
  await showChrome(page);
  await page.getByTestId('translation-switch').click();
  await expect(page.getByTestId('switch-translation-sna')).toBeVisible();
});
