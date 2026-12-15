import { expect, fillValidForm, gotoApp, test, waitForPreview } from './fixtures';

test.describe('visual regression', () => {
  test.use({ viewport: { width: 1400, height: 1000 } });

  test('frame 1 SVG with Khmer cover preview', async ({ page }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      book: 'ភាសាខ្មែរ, គណិតវិទ្យា',
      frame: 'frame-1',
    });
    const image = await waitForPreview(page);
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveScreenshot('frame-1-khmer.png', {
      animations: 'disabled',
      maxDiffPixelRatio: 0.02,
    });
  });

  test('frame 10 PNG with Khmer cover preview', async ({ page }) => {
    await gotoApp(page);
    await fillValidForm(page, {
      book: 'ភាសាខ្មែរ',
      frame: 'frame-10',
    });
    const image = await waitForPreview(page);
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveScreenshot('frame-10-khmer.png', {
      animations: 'disabled',
      maxDiffPixelRatio: 0.02,
    });
  });
});
