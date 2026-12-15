import type { Page } from '@playwright/test';
import { expect, fillValidForm, gotoApp, test, waitForPreview } from './fixtures';

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.innerWidth);
  expect(overflow.bodyWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

function expectInsideViewport(
  box: { x: number; y: number; width: number; height: number } | null,
  width: number,
  height: number,
): asserts box is { x: number; y: number; width: number; height: number } {
  expect(box).not.toBeNull();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(height + 0.5);
}

test.describe('no-scroll preview layout', () => {
  test('desktop split pane keeps preview fully visible while controls scroll', async ({ page }) => {
    const width = 1280;
    const height = 800;
    await page.setViewportSize({ width, height });
    await gotoApp(page);
    await expectNoHorizontalOverflow(page);

    const placeholder = page.getByTestId('preview-placeholder');
    await expect(placeholder).toBeVisible();
    expect(await page.getByTestId('cover-preview').count()).toBe(0);
    const placeholderBox = await placeholder.boundingBox();
    expectInsideViewport(placeholderBox, width, height);

    const previewPane = page.locator('.preview-pane');
    const controlsPane = page.locator('.controls-pane');
    const previewBox = await previewPane.boundingBox();
    expectInsideViewport(previewBox, width, height);

    await fillValidForm(page);
    const image = await waitForPreview(page);
    const imageBox = await image.boundingBox();
    expectInsideViewport(imageBox, width, height);
    expect(Math.abs((imageBox?.width ?? 0) - (placeholderBox?.width ?? 0))).toBeLessThan(8);
    expect(Math.abs((imageBox?.height ?? 0) - (placeholderBox?.height ?? 0))).toBeLessThan(8);

    const controlsBox = await controlsPane.boundingBox();
    expect(controlsBox).not.toBeNull();
    if (controlsBox && imageBox) {
      expect(imageBox.x).toBeGreaterThanOrEqual(controlsBox.x + controlsBox.width - 1);
    }

    const beforeScroll = await image.boundingBox();
    await page.evaluate(() => {
      const pane = document.querySelector('.controls-pane');
      if (pane instanceof HTMLElement) {
        pane.scrollTop = pane.scrollHeight;
      }
    });
    const scrollState = await page.evaluate(() => {
      const pane = document.querySelector('.controls-pane');
      return {
        paneScrollTop: pane instanceof HTMLElement ? pane.scrollTop : 0,
        windowScrollY: window.scrollY,
      };
    });
    expect(scrollState.paneScrollTop).toBeGreaterThan(0);
    expect(scrollState.windowScrollY).toBe(0);
    await expect(page.getByTestId('download-button')).toBeVisible();

    const afterScroll = await image.boundingBox();
    expectInsideViewport(afterScroll, width, height);
    expect(Math.abs((afterScroll?.y ?? 0) - (beforeScroll?.y ?? 0))).toBeLessThan(2);

    const downloadBox = await page.getByTestId('download-button').boundingBox();
    expect(downloadBox).not.toBeNull();
    if (downloadBox && imageBox) {
      const overlapsHorizontally =
        downloadBox.x < imageBox.x + imageBox.width &&
        imageBox.x < downloadBox.x + downloadBox.width;
      const overlapsVertically =
        downloadBox.y < imageBox.y + imageBox.height &&
        imageBox.y < downloadBox.y + downloadBox.height;
      expect(overlapsHorizontally && overlapsVertically).toBe(false);
    }
    await expectNoHorizontalOverflow(page);
  });

  test('mobile sticky preview stays visible at 390x844 while form scrolls', async ({ page }) => {
    const width = 390;
    const height = 844;
    await page.setViewportSize({ width, height });
    await gotoApp(page);
    await expectNoHorizontalOverflow(page);

    const placeholder = page.getByTestId('preview-placeholder');
    await expect(placeholder).toBeVisible();
    const placeholderBox = await placeholder.boundingBox();

    const previewPane = page.locator('.preview-pane');
    const initialPaneBox = await previewPane.boundingBox();
    expectInsideViewport(initialPaneBox, width, height);
    expect(Math.abs(initialPaneBox?.y ?? 99)).toBeLessThan(1.5);
    expect(initialPaneBox?.height ?? 0).toBeLessThanOrEqual(height * 0.38 + 1.5);
    expectInsideViewport(placeholderBox, width, height);

    await fillValidForm(page);
    const image = await waitForPreview(page);
    const imageBox = await image.boundingBox();
    expectInsideViewport(imageBox, width, height);
    expect(Math.abs((imageBox?.width ?? 0) - (placeholderBox?.width ?? 0))).toBeLessThan(8);
    expect(Math.abs((imageBox?.height ?? 0) - (placeholderBox?.height ?? 0))).toBeLessThan(8);
    if (initialPaneBox && imageBox) {
      expect(imageBox.y).toBeGreaterThanOrEqual(initialPaneBox.y - 0.5);
      expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(
        initialPaneBox.y + initialPaneBox.height + 0.5,
      );
    }
    await expectNoHorizontalOverflow(page);

    const beforeWindowY = await page.evaluate(() => window.scrollY);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect
      .poll(async () => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(beforeWindowY);

    const scrolledPaneBox = await previewPane.boundingBox();
    expectInsideViewport(scrolledPaneBox, width, height);
    expect(Math.abs(scrolledPaneBox?.y ?? 99)).toBeLessThan(1.5);
    expect(scrolledPaneBox?.height ?? 0).toBeLessThanOrEqual(height * 0.38 + 1.5);

    const scrolledImageBox = await image.boundingBox();
    expectInsideViewport(scrolledImageBox, width, height);
    if (scrolledPaneBox && scrolledImageBox) {
      expect(scrolledImageBox.y).toBeGreaterThanOrEqual(scrolledPaneBox.y - 0.5);
      expect(scrolledImageBox.y + scrolledImageBox.height).toBeLessThanOrEqual(
        scrolledPaneBox.y + scrolledPaneBox.height + 0.5,
      );
    }

    const downloadBox = await page.getByTestId('download-button').boundingBox();
    expect(downloadBox).not.toBeNull();
    if (downloadBox && scrolledPaneBox) {
      expect(downloadBox.y).toBeGreaterThanOrEqual(scrolledPaneBox.y + scrolledPaneBox.height - 1);
    }
    await expect(page.getByTestId('download-button')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('mobile sticky preview remains stable with reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoApp(page);
    await fillValidForm(page);
    const image = await waitForPreview(page);
    const before = await image.boundingBox();

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const previewPane = page.locator('.preview-pane');
    const paneBox = await previewPane.boundingBox();
    expect(Math.abs(paneBox?.y ?? 99)).toBeLessThan(1.5);
    const after = await image.boundingBox();
    expectInsideViewport(after, 390, 844);
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
    await expectNoHorizontalOverflow(page);
  });
});
