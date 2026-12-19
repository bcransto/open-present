import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import type { InkObject, InkPoint, Lesson } from '../../src/format';
import { fakeDisk } from './helpers/disk';
import { layerRow, openLessonFile, prep, sheet, teach } from './helpers/page';

/**
 * A change to a page redraws only what changed.
 *
 * The page drawer is handed the whole page after every change. An object or a
 * stroke that did not change is the very same one it was handed before, and
 * the drawer must leave what it drew for it alone: not restyle it, not move
 * it, not put it back where it already is. Otherwise each change costs more
 * the more ink a page holds, and writing on a full page falls behind the pen.
 *
 * Each test watches the page while one thing is done, and lists everything
 * the drawer touched. speed.spec.ts measures what this buys.
 */
const STROKES = 40;

/** A short wavy stroke, one of a column of them down the page. */
function wave(index: number, left: number): InkPoint[] {
  return Array.from({ length: 12 }, (_, step): InkPoint => [left + step * 12, 140 + index * 14 + Math.sin(step) * 4, 0.5]);
}

/**
 * One page with a button `o1`, the answer it shows `o2`, a box `o3`, and
 * below them a column of permanent ink, `o4` on, beside one of class ink, `k1` on.
 */
function inkyLesson(): Lesson {
  const ink = Array.from(
    { length: STROKES },
    (_, index): InkObject => ({ id: `o${index + 4}`, type: 'ink', layer: 'upper', z: index, color: '#0b6e8f', width: 3, points: wave(index, 60) }),
  );
  const classInk = Array.from(
    { length: STROKES },
    (_, index): InkObject => ({ id: `k${index + 1}`, type: 'ink', layer: 'class', z: index, color: '#c0392b', width: 3, points: wave(index, 330) }),
  );
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Inky',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 60, y: 40, width: 110, height: 34, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Reveal', onTap: { toggle: ['o2'] } },
          { id: 'o2', type: 'text', layer: 'middle', z: 1, x: 200, y: 46, width: 90, autoWidth: true, text: 'The answer', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530', hidden: true },
          { id: 'o3', type: 'shape', layer: 'middle', z: 2, shape: 'rect', x: 400, y: 36, width: 120, height: 42, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 },
          ...ink,
          ...classInk,
        ],
      },
    ],
  };
}

/** A point on screen, from a place on the page in points. */
async function onScreen(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = box.width / 612;
  return [box.x + x * scale, box.y + y * scale];
}

/** Presses at one place on the page, drags to another and lets go. Both are in points. */
async function dragOnPage(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...(await onScreen(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)), { steps: 3 });
  await page.mouse.move(...(await onScreen(page, ...to)), { steps: 3 });
  await page.mouse.up();
}

/**
 * Does something, and says what on the page was touched while it was done:
 * the id of each object and each stroke of class ink that was restyled, moved,
 * added or taken away, in order. Anything else that was touched, such as the
 * stroke being drawn, is left out: the question is which of the lesson's own
 * things were redrawn.
 */
async function touchedBy(page: Page, action: () => Promise<void>): Promise<string[]> {
  await page.evaluate(() => {
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => void records.push(...list));
    observer.observe(document.querySelector('.op-surface')!, { subtree: true, childList: true, attributes: true, characterData: true });
    Object.assign(window, { __watch: { observer, records } });
  });
  await action();
  return page.evaluate(async () => {
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const { observer, records } = (window as unknown as { __watch: { observer: MutationObserver; records: MutationRecord[] } }).__watch;
    records.push(...observer.takeRecords());
    observer.disconnect();

    const ids = new Set<string>();
    for (const record of records) {
      for (const node of [record.target, ...record.addedNodes, ...record.removedNodes]) {
        const element = node instanceof Element ? node : node.parentElement;
        const id =
          element?.closest<HTMLElement>('[data-object-id]')?.dataset.objectId ?? element?.closest<SVGElement>('[data-stroke-id]')?.dataset.strokeId;
        if (id !== undefined) ids.add(id);
      }
    }
    const number = (id: string): number => Number(id.slice(1));
    return [...ids].sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0) || number(a) - number(b));
  });
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'Inky', writeLessonFile({ lesson: inkyLesson(), assets: new Map() }));
  await expect(page.locator('.op-ink')).toHaveCount(STROKES);
  await expect(page.locator('.op-class-ink path')).toHaveCount(STROKES);
});

test.describe('while preparing', () => {
  test('dragging a box touches only the box', async ({ page }) => {
    expect(await touchedBy(page, () => dragOnPage(page, [460, 57], [360, 90]))).toEqual(['o3']);
  });

  test('nudging a box with an arrow touches only the box', async ({ page }) => {
    await page.mouse.click(...(await onScreen(page, 460, 57)));
    expect(await touchedBy(page, () => page.keyboard.press('ArrowRight'))).toEqual(['o3']);
  });

  test('holding an arrow down touches only the box, while it is held and when it is let go', async ({ page }) => {
    await page.mouse.click(...(await onScreen(page, 460, 57)));
    expect(
      await touchedBy(page, async () => {
        for (let press = 0; press < 5; press++) await page.keyboard.down('ArrowDown');
      }),
    ).toEqual(['o3']);
    expect(await touchedBy(page, () => page.keyboard.up('ArrowDown'))).toEqual(['o3']);
  });

  test('undoing the drag touches only the box', async ({ page }) => {
    await dragOnPage(page, [460, 57], [360, 90]);
    expect(await touchedBy(page, () => page.keyboard.press('Meta+z'))).toEqual(['o3']);
  });

  test('selecting another object touches only the two whose outlines change', async ({ page }) => {
    await page.mouse.click(...(await onScreen(page, 460, 57)));
    expect(await touchedBy(page, async () => page.mouse.click(...(await onScreen(page, 115, 57))))).toEqual(['o1', 'o3']);
  });

  test('a stroke of the pen touches only the new stroke', async ({ page }) => {
    await page.keyboard.press('b');
    expect(await touchedBy(page, () => dragOnPage(page, [60, 110], [300, 115]))).toEqual([`o${STROKES + 4}`]);
  });

  test('rubbing through one stroke touches that stroke and the stroke made of what is left beyond the cut, and restacks the objects above them', async ({ page }) => {
    await page.keyboard.press('e');
    // Across the first stroke of permanent ink, and nothing else. What is left beyond the cut is a new object
    // straight above it, and there is no stacking number between it and the next, so each object above is
    // given a new one: see stacking.ts. Nothing under it is touched, and no class ink.
    const strokes = Array.from({ length: STROKES + 1 }, (_, index) => `o${index + 4}`);
    expect(await touchedBy(page, () => dragOnPage(page, [100, 126], [100, 139]))).toEqual(strokes);
  });

  test('rubbing a stroke right out touches only that stroke', async ({ page }) => {
    await page.keyboard.press('e');
    // With the small eraser, which can be run along the first stroke of permanent ink without reaching the second.
    await page.getByRole('group', { name: 'Eraser size' }).getByRole('button', { name: 'Small' }).click();
    expect(await touchedBy(page, () => dragOnPage(page, [50, 140], [200, 140]))).toEqual(['o4']);
  });

  test('locking a box by its padlock touches only the box', async ({ page }) => {
    const padlock = layerRow(page, 'Rectangle').getByRole('button', { name: 'Locked', exact: true });
    expect(await touchedBy(page, () => padlock.click())).toEqual(['o3']);
  });

  test('ignoring locks touches only what is locked', async ({ page }) => {
    await layerRow(page, 'Rectangle').getByRole('button', { name: 'Locked', exact: true }).click();
    expect(await touchedBy(page, () => page.getByRole('button', { name: 'Ignore Locks', exact: true }).click())).toEqual(['o3']);
  });
});

test.describe('while teaching', () => {
  test.beforeEach(async ({ page }) => {
    await teach(page);
  });

  test('a stroke of the pen touches only the new stroke', async ({ page }) => {
    await page.keyboard.press('b');
    expect(await touchedBy(page, () => dragOnPage(page, [60, 110], [300, 115]))).toEqual([`k${STROKES + 1}`]);
  });

  test('rubbing through one stroke touches only that stroke, and the stroke made of what is left beyond the cut', async ({ page }) => {
    await page.keyboard.press('e');
    expect(await touchedBy(page, () => dragOnPage(page, [370, 126], [370, 139]))).toEqual(['k1', `k${STROKES + 1}`]);
  });

  test('drawing a shape touches only the new shape', async ({ page }) => {
    await page.keyboard.press('u');
    expect(await touchedBy(page, () => dragOnPage(page, [200, 95], [310, 130]))).toEqual([`o${STROKES + 4}`]);
  });

  test('tapping a button touches only what it shows', async ({ page }) => {
    expect(await touchedBy(page, async () => page.mouse.click(...(await onScreen(page, 115, 57))))).toEqual(['o2']);
    await expect(page.locator('.op-text', { hasText: 'The answer' })).toBeVisible();
  });

  test('going back to preparing touches only what looks different there', async ({ page }) => {
    // The answer starts hidden: while teaching it is not there, and while preparing it shows faintly.
    expect(await touchedBy(page, () => prep(page))).toEqual(['o2']);
  });

  test('dragging a box touches only the box', async ({ page }) => {
    expect(await touchedBy(page, () => dragOnPage(page, [460, 57], [360, 90]))).toEqual(['o3']);
  });

  test('going back to preparing after a box was dragged touches only it and what starts hidden', async ({ page }) => {
    await dragOnPage(page, [460, 57], [360, 90]);
    // The box was moved in class, which is not shown while preparing.
    expect(await touchedBy(page, () => prep(page))).toEqual(['o2', 'o3']);
    expect(await touchedBy(page, () => teach(page))).toEqual(['o2', 'o3']);
  });
});
