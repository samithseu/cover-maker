import { expect, gotoApp, test } from './fixtures';

async function themeSnapshot(page: Parameters<typeof gotoApp>[0]) {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const form = document.querySelector('.input-form');
    const input = document.querySelector('#school');
    const headerIcon = document.querySelector('.header-icon');
    return {
      rootColorScheme: root.colorScheme,
      bodyBackground: body.backgroundColor,
      bodyColor: body.color,
      formBackground: form ? getComputedStyle(form).backgroundColor : '',
      inputBackground: input ? getComputedStyle(input).backgroundColor : '',
      inputColor: input ? getComputedStyle(input).color : '',
      headerIconBackground: headerIcon ? getComputedStyle(headerIcon).backgroundColor : '',
    };
  });
}

test.describe('OS light/dark theme and scrollbars', () => {
  test('follows prefers-color-scheme automatically and switches live', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoApp(page);
    const light = await themeSnapshot(page);
    expect(light.rootColorScheme).toBe('light dark');
    expect(light.bodyBackground).toBe('rgb(243, 244, 246)');
    expect(light.formBackground).toBe('rgb(255, 255, 255)');
    expect(light.headerIconBackground).toBe('rgb(255, 255, 255)');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect
      .poll(async () => (await themeSnapshot(page)).bodyBackground)
      .toBe('rgb(11, 18, 32)');
    const dark = await themeSnapshot(page);
    expect(dark.rootColorScheme).toBe('light dark');
    expect(dark.formBackground).toBe('rgb(17, 24, 39)');
    expect(dark.inputBackground).toBe('rgb(17, 24, 39)');
    expect(dark.headerIconBackground).toBe('rgb(255, 255, 255)');
    expect(dark.bodyColor).not.toBe(light.bodyColor);
    expect(dark.inputColor).not.toBe(light.inputColor);
    expect(dark.bodyBackground).not.toBe(light.bodyBackground);

    // Switching back must be CSS-driven and immediate as well.
    await page.emulateMedia({ colorScheme: 'light' });
    await expect
      .poll(async () => (await themeSnapshot(page)).bodyBackground)
      .toBe('rgb(243, 244, 246)');
  });

  test('uses thin stable scrollbars with themed colors on all scroll containers', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoApp(page);
    const readScrollbars = () =>
      page.evaluate(() => {
        const styles = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) {
            throw new Error(`Missing ${selector}`);
          }
          const style = getComputedStyle(element);
          return {
            width: style.scrollbarWidth,
            gutter: style.scrollbarGutter,
            color: style.scrollbarColor,
          };
        };
        return {
          html: styles('html'),
          pane: styles('.controls-pane'),
          textarea: styles('#book'),
        };
      });

    const light = await readScrollbars();
    for (const target of [light.html, light.pane, light.textarea]) {
      expect(target.width).toBe('thin');
      expect(target.gutter).toBe('stable');
      expect(target.color).not.toBe('auto');
    }
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => (await readScrollbars()).html.color).not.toBe(light.html.color);
    const dark = await readScrollbars();
    expect(dark.html.gutter).toBe('stable');
    expect(dark.pane.gutter).toBe('stable');
    expect(dark.textarea.gutter).toBe('stable');
  });

  test('gutter keeps layout stable when textarea and controls overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoApp(page);
    const measure = () =>
      page.evaluate(() => {
        const form = document.querySelector('.input-form');
        const textarea = document.querySelector('#book');
        const pane = document.querySelector('.controls-pane');
        if (
          !(form instanceof HTMLElement) ||
          !(textarea instanceof HTMLTextAreaElement) ||
          !(pane instanceof HTMLElement)
        ) {
          throw new Error('Missing layout elements');
        }
        const formRect = form.getBoundingClientRect();
        return {
          formX: formRect.x,
          formWidth: formRect.width,
          textareaClientWidth: textarea.clientWidth,
          paneClientWidth: pane.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
        };
      });

    const before = await measure();
    await page
      .locator('#book')
      .fill(Array.from({ length: 24 }, (_, index) => `Subject ${index + 1}`).join('\n'));
    const after = await measure();
    expect(Math.abs(after.formX - before.formX)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.formWidth - before.formWidth)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.textareaClientWidth - before.textareaClientWidth)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.paneClientWidth - before.paneClientWidth)).toBeLessThanOrEqual(1);
    expect(after.documentWidth).toBeLessThanOrEqual(after.viewportWidth);
  });

  test('mobile root gutter keeps page width stable while scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page);
    const measure = () =>
      page.evaluate(() => {
        const form = document.querySelector('.input-form');
        if (!(form instanceof HTMLElement)) {
          throw new Error('Missing form');
        }
        const rect = form.getBoundingClientRect();
        return {
          x: rect.x,
          width: rect.width,
          gutter: getComputedStyle(document.documentElement).scrollbarGutter,
          scrollbarWidth: getComputedStyle(document.documentElement).scrollbarWidth,
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
        };
      });
    const before = await measure();
    expect(before.gutter).toBe('stable');
    expect(before.scrollbarWidth).toBe('thin');
    await page
      .locator('#book')
      .fill(Array.from({ length: 30 }, (_, index) => `Subject ${index + 1}`).join('\n'));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const after = await measure();
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
    expect(after.documentWidth).toBeLessThanOrEqual(after.viewportWidth);
  });
});
