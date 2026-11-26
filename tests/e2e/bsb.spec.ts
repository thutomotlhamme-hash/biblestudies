import { expect, test } from '@playwright/test';
import { assertScriptureVerbatim, openAt, showChrome, TEXT } from './helpers';

test('the Berean Standard Bible: switch to it, read it word for word, its Psalm titles and footnoted verses', async ({ page }) => {
  await openAt(page, 'John.3', 16);
  await showChrome(page);
  await page.getByTestId('translation-switch').click();
  await page.getByTestId('switch-translation-bsb').click();
  await expect(page.locator('[data-ref="John.3.16"] [data-scripture-text]').first()).toHaveText(TEXT.bsb['John.3.16'], { timeout: 15000 });
  await assertScriptureVerbatim(page, '[data-testid="reading-page"]', 'bsb');

  await openAt(page, 'Ps.3', 1, { settings: { translation: 'bsb' } });
  await expect(page.getByTestId('psalm-title').first()).toHaveText('A Psalms of David, when he fled from his son Absalom.');
  await assertScriptureVerbatim(page, '[data-testid="reading-page"]', 'bsb');

  await openAt(page, 'Matt.17', 21, { settings: { translation: 'bsb' } });
  await expect(page.locator('[data-ref="Matt.17.21"] [data-testid="omitted-verse"]').first()).toBeVisible();
});

test('a thumb tab opens just that part of the Bible — Paul’s letters, nothing to scroll past', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the thumb index is on wide screens');
  await openAt(page, 'Gen.1', 1);
  await page.getByTestId('thumb-Rom').click();
  const contents = page.getByTestId('contents');
  await expect(contents.getByTestId('contents-division')).toContainText('Pauline Epistles');
  await expect(contents.getByTestId('contents-book-Rom')).toBeInViewport();
  await expect(contents.getByTestId('contents-book-Phlm')).toBeInViewport();
  await expect(contents.getByTestId('contents-book-Gen')).toHaveCount(0);
  await expect(contents.getByTestId('contents-book-Matt')).toHaveCount(0);
  await contents.getByTestId('contents-all-books').click();
  await expect(contents.getByTestId('contents-book-Gen')).toBeVisible();
});
