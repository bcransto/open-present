import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { buildPdf } from '../helpers/minimal-pdf';

/** Three pages of different sizes, each with a rectangle of a different grey. */
const PAGES = [
  { width: 612, height: 792, gray: 0.9 },
  { width: 792, height: 612, gray: 0.6 },
  { width: 612, height: 1008, gray: 0.3 },
];
const THREE_PAGES = buildPdf(PAGES);

const counter = (page: Page) => page.getByRole('status');
const sheet = (page: Page) => page.locator('.op-page');
const background = (page: Page) => page.locator('canvas.op-background');

async function importPdf(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from(bytes),
  });
}

/** The sheet's size on screen, and its canvas's size in pixels. */
async function sizes(page: Page) {
  return page.evaluate(() => {
    const sheetBox = document.querySelector('.op-page')!.getBoundingClientRect();
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.op-background');
    const canvasBox = canvas?.getBoundingClientRect();
    return {
      sheet: { width: sheetBox.width, height: sheetBox.height },
      canvas: canvas && canvasBox
        ? { pixelWidth: canvas.width, pixelHeight: canvas.height, width: canvasBox.width, height: canvasBox.height }
        : null,
      pixelRatio: window.devicePixelRatio,
    };
  });
}

/** The colour drawn at a point on the page, given in PDF points from the top-left. */
async function colourAt(page: Page, x: number, y: number, pageSize: { width: number; height: number }) {
  return page.evaluate(
    ([fx, fy]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.op-background');
      if (!canvas) return null;
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext('2d')!;
      context.drawImage(canvas, 0, 0);
      const [r, g, b] = context.getImageData(Math.floor(fx! * canvas.width), Math.floor(fy! * canvas.height), 1, 1).data;
      return [r, g, b];
    },
    [x / pageSize.width, y / pageSize.height],
  );
}

function grey(level: number) {
  const value = level * 255;
  return [expect.closeTo(value, -0.5), expect.closeTo(value, -0.5), expect.closeTo(value, -0.5)];
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
});

test.describe('a new lesson from a three-page PDF', () => {
  test.beforeEach(async ({ page }) => {
    await importPdf(page, 'Energy Transfer.pdf', THREE_PAGES);
    await expect(counter(page)).toHaveText('1 / 3');
  });

  test('is named after the file and starts on its first page', async ({ page }) => {
    await expect(page.getByText('Energy Transfer', { exact: true })).toBeVisible();
    await expect(sheet(page)).toHaveAttribute('data-page-id', 'p1');
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  test('has three pages, each the shape of its PDF page', async ({ page }) => {
    for (const [index, spec] of PAGES.entries()) {
      await expect(counter(page)).toHaveText(`${index + 1} / 3`);
      await expect
        .poll(async () => {
          const { sheet } = await sizes(page);
          return sheet.width / sheet.height;
        })
        .toBeCloseTo(spec.width / spec.height, 2);
      await page.keyboard.press('ArrowRight');
    }
  });

  test('draws each page from its own PDF page', async ({ page }) => {
    for (const spec of PAGES) {
      // The middle of the page is inside the rectangle. A point half an inch
      // in from the corner is on the white margin around it.
      await expect.poll(() => colourAt(page, spec.width / 2, spec.height / 2, spec)).toEqual(grey(spec.gray));
      expect(await colourAt(page, 36, 36, spec)).toEqual([255, 255, 255]);
      await page.keyboard.press('ArrowRight');
    }
  });

  test('puts the rectangle exactly where the PDF has it', async ({ page }) => {
    const [spec] = PAGES;
    await expect(background(page)).toBeVisible();
    // The rectangle starts 72 points in from each edge.
    expect(await colourAt(page, 68, spec!.height / 2, spec!)).toEqual([255, 255, 255]);
    expect(await colourAt(page, 76, spec!.height / 2, spec!)).toEqual(grey(0.9));
    expect(await colourAt(page, spec!.width / 2, 68, spec!)).toEqual([255, 255, 255]);
    expect(await colourAt(page, spec!.width / 2, 76, spec!)).toEqual(grey(0.9));
    expect(await colourAt(page, spec!.width - 76, spec!.height - 76, spec!)).toEqual(grey(0.9));
    expect(await colourAt(page, spec!.width - 68, spec!.height - 68, spec!)).toEqual([255, 255, 255]);
  });

  test('takes a blank page in the middle, with no background of its own', async ({ page }) => {
    await expect(background(page)).toBeVisible();
    await page.getByRole('button', { name: 'New landscape page' }).click();
    await expect(counter(page)).toHaveText('2 / 4');
    await expect(background(page)).toHaveCount(0);

    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('3 / 4');
    await expect.poll(() => colourAt(page, 396, 306, PAGES[1]!)).toEqual(grey(0.6));
  });

  test('is replaced by the next PDF that is opened', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    await importPdf(page, 'One Page.pdf', buildPdf([{ width: 792, height: 612, gray: 0.5 }]));

    await expect(counter(page)).toHaveText('1 / 1');
    await expect(page.getByText('One Page', { exact: true })).toBeVisible();
    await expect.poll(() => colourAt(page, 396, 306, { width: 792, height: 612 })).toEqual(grey(0.5));
  });
});

test.describe('a PDF background is sharp', () => {
  test('one canvas pixel for each screen pixel on an ordinary display', async ({ page }) => {
    await importPdf(page, 'Energy Transfer.pdf', THREE_PAGES);
    await expect(background(page)).toBeVisible();

    const { sheet, canvas, pixelRatio } = await sizes(page);
    expect(pixelRatio).toBe(1);
    expect(canvas!.pixelWidth).toBe(Math.round(sheet.width));
    expect(canvas!.pixelHeight).toBe(Math.round(sheet.height));
    expect(canvas!.width).toBeCloseTo(sheet.width, 0);
    expect(canvas!.height).toBeCloseTo(sheet.height, 0);
  });

  test('is redrawn at the new size when the window grows', async ({ page }) => {
    await importPdf(page, 'Energy Transfer.pdf', THREE_PAGES);
    await expect(background(page)).toBeVisible();
    const before = await sizes(page);

    await page.setViewportSize({ width: 1800, height: 1000 });

    await expect.poll(async () => (await sizes(page)).canvas?.pixelWidth).toBeGreaterThan(before.canvas!.pixelWidth + 300);
    const after = await sizes(page);
    expect(after.canvas!.pixelWidth).toBe(Math.round(after.sheet.width));
    expect(await colourAt(page, 306, 396, PAGES[0]!)).toEqual(grey(0.9));
  });

  test.describe('on a Retina display', () => {
    test.use({ deviceScaleFactor: 2 });

    test('two canvas pixels for each CSS pixel', async ({ page }) => {
      await importPdf(page, 'Energy Transfer.pdf', THREE_PAGES);
      await expect(background(page)).toBeVisible();

      const { sheet, canvas, pixelRatio } = await sizes(page);
      expect(pixelRatio).toBe(2);
      expect(canvas!.pixelWidth).toBe(Math.round(sheet.width * 2));
      expect(canvas!.pixelHeight).toBe(Math.round(sheet.height * 2));
      expect(canvas!.width).toBeCloseTo(sheet.width, 0);
    });
  });

  test.describe('at full width on a 4K display', () => {
    test.use({ viewport: { width: 3840, height: 2160 } });

    test('a portrait page is drawn more than 3,000 pixels wide, with crisp edges', async ({ page }) => {
      await importPdf(page, 'Energy Transfer.pdf', THREE_PAGES);
      await expect(background(page)).toBeVisible();

      const { sheet, canvas } = await sizes(page);
      expect(canvas!.pixelWidth).toBe(Math.round(sheet.width));
      expect(canvas!.pixelWidth).toBeGreaterThan(3000);

      // At this size a PDF point is about five pixels. The rectangle's edge is
      // at 72 points, and the colour changes fully within half a point of it.
      const [spec] = PAGES;
      expect(await colourAt(page, 71.5, 396, spec!)).toEqual([255, 255, 255]);
      expect(await colourAt(page, 72.5, 396, spec!)).toEqual(grey(0.9));
    });
  });
});

test.describe('the data files PDF.js needs for some PDFs', () => {
  // A missing file would come back as the app's own HTML page, so check what
  // each file is, not only that something was served.
  const files: Array<[path: string, startsWith: number[], atLeast: number]> = [
    ['pdfjs/standard_fonts/LiberationSans-Regular.ttf', [0x00, 0x01, 0x00, 0x00], 100_000],
    ['pdfjs/cmaps/Adobe-Japan1-UCS2.bcmap', [], 10_000],
    ['pdfjs/wasm/openjpeg.wasm', [0x00, 0x61, 0x73, 0x6d], 100_000],
    ['pdfjs/wasm/jbig2.wasm', [0x00, 0x61, 0x73, 0x6d], 50_000],
    ['pdfjs/iccs/CGATS001Compat-v2-micro.icc', [], 5_000],
  ];

  for (const [path, startsWith, atLeast] of files) {
    test(`${path} is served beside the app`, async ({ page }) => {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type'] ?? '').not.toContain('text/html');
      const body = await response.body();
      expect(body.length).toBeGreaterThan(atLeast);
      expect([...body.subarray(0, startsWith.length)]).toEqual(startsWith);
    });
  }
});

test.describe('a PDF with text in a font it does not carry', () => {
  test('draws the text without complaint', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });

    const spec = { width: 612, height: 792, gray: 1, text: 'Kinetic energy' };
    await importPdf(page, 'Text.pdf', buildPdf([spec]));
    await expect(background(page)).toBeVisible();

    // Count dark pixels in the band where the line of text sits.
    const darkPixels = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.op-background')!;
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext('2d')!;
      context.drawImage(canvas, 0, 0);
      const scale = canvas.width / 612;
      const band = context.getImageData(
        Math.round(90 * scale),
        Math.round((396 - 48) * scale),
        Math.round(340 * scale),
        Math.round(60 * scale),
      ).data;
      let dark = 0;
      for (let i = 0; i < band.length; i += 4) if (band[i]! < 80) dark++;
      return dark;
    });

    expect(darkPixels).toBeGreaterThan(500);
    expect(problems).toEqual([]);
  });
});

test.describe('the New from PDF button', () => {
  test('opens a file picker for PDFs and starts a lesson from the one chosen', async ({ page }) => {
    const choosing = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'New from PDF' }).click();
    const chooser = await choosing;

    expect(chooser.isMultiple()).toBe(false);
    await chooser.setFiles({ name: 'Waves.pdf', mimeType: 'application/pdf', buffer: Buffer.from(THREE_PAGES) });

    await expect(counter(page)).toHaveText('1 / 3');
    await expect(page.getByText('Waves', { exact: true })).toBeVisible();
  });

  test('says so when the file is not a PDF, and leaves the open lesson alone', async ({ page }) => {
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');

    await importPdf(page, 'notes.pdf', new TextEncoder().encode('These are my notes, not a PDF.'));

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('notes.pdf: This file is not a PDF, or it is damaged.');
    await expect(counter(page)).toHaveText('2 / 2');
    await expect(page.getByText('Untitled Lesson')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New from PDF' })).toBeEnabled();

    await alert.getByRole('button', { name: 'Dismiss' }).click();
    await expect(alert).toHaveCount(0);
  });

  test('can open the same file twice in a row', async ({ page }) => {
    await importPdf(page, 'Waves.pdf', THREE_PAGES);
    await expect(counter(page)).toHaveText('1 / 3');
    await page.keyboard.press('ArrowRight');
    await expect(counter(page)).toHaveText('2 / 3');

    await importPdf(page, 'Waves.pdf', THREE_PAGES);
    await expect(counter(page)).toHaveText('1 / 3');
  });
});
