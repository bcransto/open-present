import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { Step } from '../../src/headless/steps';
import { PEN_COLOURS } from '../../src/model';
import { fakeDisk } from './helpers/disk';
import { counter, openLessonFile, prep, sheet, teach } from './helpers/page';
import { op, root } from './helpers/tool';

/**
 * How much work the app does on a page full of ink.
 *
 * Every change to a page redraws every object on it, so the more ink a page
 * holds, the more each change costs. This measures that, on lessons the
 * command line tool builds with 100, 500 and 2,000 strokes to a page: of
 * permanent ink, as when preparing, and of class ink, as when teaching.
 *
 * What is measured is the time the browser's main thread is busy because of
 * one action, which Chrome itself reports. Everything the app does happens on
 * that thread: its own code, working out styles, laying out and painting.
 * While it is busy the page cannot follow the pen. A screen is redrawn every
 * 16.7 thousandths of a second, so anything under that fits between two
 * frames and cannot be seen.
 *
 * Times are reported, not required: no limit here fails a run, because the
 * machines that run the checks on GitHub are slower than a Mac and vary from
 * one run to the next. An ordinary run measures the smallest lesson only,
 * which keeps this file working. For the full set, and the lessons
 * themselves to try on the classroom panel:
 *
 *   npm run speed
 */
const FULL = process.env.SPEED === 'full';
/** How many strokes each page holds. */
const SIZES = FULL ? [100, 500, 2000] : [100];
/** How many times slower than this machine to make the page's processor, to stand in for an older one. */
const SLOWDOWNS = FULL ? [1, 4] : [1];
/** How many times each action is measured. The middle result is the one kept. */
const REPEATS = FULL ? 5 : 1;
/** How many places the pointer visits in one drag. */
const MOVES = FULL ? 20 : 6;

const outDir = `${root}test-results/speed/`;

// One at a time, so that nothing else this file does is running while something is measured.
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

/** Where each stroke goes: a grid of cells below the top of the page, one stroke to a cell. */
const INK_AREA = { left: 40, top: 110, width: 532, height: 650 };
/** How many places the pen was reported at in one stroke, about what a pen sends for one letter. */
const POINTS_IN_A_STROKE = 24;

/** The steps for one page's worth of strokes: short wavy lines, like the strokes of handwriting. */
function strokes(count: number, page: number, ink: 'permanent' | 'class'): Step[] {
  const columns = Math.round(Math.sqrt((count * INK_AREA.width) / INK_AREA.height));
  const rows = Math.ceil(count / columns);
  const cell = { width: INK_AREA.width / columns, height: INK_AREA.height / rows };
  return Array.from({ length: count }, (_, index): Step => {
    const left = INK_AREA.left + (index % columns) * cell.width;
    const middle = INK_AREA.top + (Math.floor(index / columns) + 0.5) * cell.height;
    const points = Array.from({ length: POINTS_IN_A_STROKE }, (__, step): [number, number] => {
      const along = step / (POINTS_IN_A_STROKE - 1);
      return [left + along * cell.width * 0.8, middle + Math.sin(along * 3 * Math.PI + index) * cell.height * 0.3];
    });
    const pen = { color: PEN_COLOURS[index % 4]!.value, width: index % 3 === 0 ? 3 : 1.5 };
    return { do: 'drawStroke', page, ink, pen, points };
  });
}

/** A button, the answer it shows, and a box to drag, across the top of a page. */
function furniture(page: number, firstId: number): Step[] {
  const [button, answer] = [`o${firstId}`, `o${firstId + 1}`];
  return [
    { do: 'addShape', page, box: { x: 60, y: 40, width: 110, height: 34 } },
    { do: 'labelShapes', page, ids: [button], label: 'Reveal' },
    { do: 'addText', page, at: [200, 46], words: 'The answer' },
    { do: 'setStartsHidden', page, id: answer, hidden: true },
    { do: 'setTapTarget', page, button, target: answer },
    { do: 'addShape', page, box: { x: 400, y: 36, width: 120, height: 42 } },
  ];
}

/**
 * The steps for a lesson of four pages, each with `count` strokes. The first
 * two hold permanent ink, for preparing. The last two hold class ink, for
 * teaching. The first of each pair also has a button and a box to drag.
 */
function inkLesson(count: number): Step[] {
  return [
    ...furniture(1, 1),
    ...strokes(count, 1, 'permanent'),
    { do: 'addBlankPage' },
    ...strokes(count, 2, 'permanent'),
    { do: 'addBlankPage' },
    ...furniture(3, 3 + 2 * count + 1),
    ...strokes(count, 3, 'class'),
    { do: 'addBlankPage' },
    ...strokes(count, 4, 'class'),
  ];
}

/** How long the page's main thread has been busy since it loaded, in thousandths of a second. */
async function busyFor(chrome: CDPSession): Promise<number> {
  const { metrics } = await chrome.send('Performance.getMetrics');
  return metrics.find((metric) => metric.name === 'TaskDuration')!.value * 1000;
}

/** Waits until the page has drawn a frame that started after now. */
const drawn = (page: Page): Promise<void> =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const middleOf = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

interface Bench {
  page: Page;
  chrome: CDPSession;
}

/** How long one action keeps the main thread busy, until the page has been drawn again. The middle of several goes. */
async function costOf({ page, chrome }: Bench, action: (go: number) => Promise<void>): Promise<number> {
  const costs: number[] = [];
  for (let go = 0; go < REPEATS; go++) {
    const before = await busyFor(chrome);
    await action(go);
    await drawn(page);
    costs.push((await busyFor(chrome)) - before);
  }
  return middleOf(costs);
}

/** A point on the sheet, from a place on the page in points. */
async function onScreen(page: Page, at: readonly [number, number]): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = box.width / 612;
  return [box.x + at[0] * scale, box.y + at[1] * scale];
}

/**
 * A drag across the page, one place to a frame, as a hand moves. Gives back
 * how long each move keeps the main thread busy, and how long letting go does.
 *
 * Each move's time includes what it costs to make the move from here and to
 * wait for the frame after it. "Move the pointer", which does nothing else,
 * shows how much that is.
 *
 * @param from where the press lands, in points on the page
 * @param by how far the drag goes in all
 * @param how.press `false` to move the pointer along the same path with nothing pressed
 * @param how.thereAndBack `true` to drag back again on every other go, for a drag that moves what it presses on
 */
async function dragCost(
  bench: Bench,
  from: readonly [number, number],
  by: readonly [number, number],
  how: { press?: boolean; thereAndBack?: boolean } = {},
): Promise<{ move: number; lift: number }> {
  const { page, chrome } = bench;
  const press = how.press ?? true;
  const moves: number[] = [];
  const lifts: number[] = [];
  for (let go = 0; go < REPEATS; go++) {
    const back = how.thereAndBack === true && go % 2 === 1;
    // Unless it goes there and back, each go is a little lower, so the strokes it draws do not pile up on one another.
    const start: [number, number] = how.thereAndBack ? [from[0] + (back ? by[0] : 0), from[1] + (back ? by[1] : 0)] : [from[0], from[1] + go * 3];
    const [dx, dy] = back ? [-by[0], -by[1]] : by;
    await page.mouse.move(...(await onScreen(page, start)));
    if (press) await page.mouse.down();
    await drawn(page);

    const before = await busyFor(chrome);
    for (let step = 1; step <= MOVES; step++) {
      // A little up and down on the way, and exactly where it was going at the end.
      const wobble = step < MOVES ? Math.sin(step) * 4 : 0;
      const at: [number, number] = [start[0] + (dx * step) / MOVES, start[1] + (dy * step) / MOVES + wobble];
      await page.mouse.move(...(await onScreen(page, at)));
      await drawn(page);
    }
    const moved = await busyFor(chrome);
    moves.push((moved - before) / MOVES);

    if (press) await page.mouse.up();
    await drawn(page);
    lifts.push((await busyFor(chrome)) - moved);
  }
  return { move: middleOf(moves), lift: middleOf(lifts) };
}

/**
 * Lets the copy the app stores after a change be stored, so that it does not
 * land in the middle of a measurement. An everyday run does not wait: its
 * times are not for reading.
 */
// Fixed wait (app clock): past the app’s 0.8 seconds before it stores a copy, in real time, in a full run. An everyday run waits no time.
const settle = (page: Page): Promise<void> => page.waitForTimeout(FULL ? 1300 : 0);
/** Long enough for that copy to be stored, 0.8 seconds after a change, with time to spare. */
const STORING = FULL ? 1500 : 1000;

interface Row {
  strokes: number;
  slowdown: number;
  mode: 'Prep' | 'Teach';
  action: string;
  /** Thousandths of a second the main thread is busy. */
  ms: number;
}

const rows: Row[] = [];

for (const count of SIZES) {
  test(`a page of ${count} strokes`, async ({ page }, testInfo) => {
    // The slow thing is what is measured: a full run draws and times thousands of strokes, with the processor slowed, and waits for each stored copy.
    test.setTimeout(600_000);

    // ---- The lesson, built by the tool ----
    mkdirSync(outDir, { recursive: true });
    const stepsFile = testInfo.outputPath('steps.json');
    const lessonFile = `${outDir}ink-${count}.op`;
    writeFileSync(stepsFile, JSON.stringify(inkLesson(count)));
    const started = Date.now();
    await op('run', stepsFile, '--out', lessonFile);
    const building = Date.now() - started;
    const bytes = new Uint8Array(readFileSync(lessonFile));
    const { lesson } = readLessonFile(bytes);
    const inkOn = (layer: string) => lesson.pages.map((each) => each.objects.filter((object) => object.type === 'ink' && object.layer === layer).length);
    expect(inkOn('upper')).toEqual([count, count, 0, 0]);
    expect(inkOn('class')).toEqual([0, 0, count, count]);

    // ---- In the app ----
    await fakeDisk(page);
    await page.goto('./');
    await openLessonFile(page, `ink-${count}`, bytes);
    const chrome = await page.context().newCDPSession(page);
    await chrome.send('Performance.enable');
    const bench: Bench = { page, chrome };

    for (const slowdown of SLOWDOWNS) {
      await chrome.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
      const note = (mode: Row['mode'], action: string, ms: number): void => {
        rows.push({ strokes: count, slowdown, mode, action, ms });
      };

      // Preparing, on a page of permanent ink.
      await prep(page);
      await page.keyboard.press('v');
      // Fixed wait (app clock): `settle` sits through the app’s wait before it stores a copy, in a full run, so that the storing does not land in what is measured next.
      await settle(page);
      note('Prep', 'Move the pointer over the ink, each move', (await dragCost(bench, [80, 300], [300, 200], { press: false })).move);
      const box = await dragCost(bench, [460, 57], [-150, 0], { thereAndBack: true });
      note('Prep', 'Drag a box, each move', box.move);
      note('Prep', 'Drop the box', box.lift);
      // The box really was dragged, so there is a move to undo.
      await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
      note('Prep', 'Undo or redo', await costOf(bench, (go) => page.keyboard.press(go % 2 === 0 ? 'Meta+z' : 'Shift+Meta+z')));
      await page.keyboard.press('b');
      const prepPen = await dragCost(bench, [80, 90], [300, 0]);
      note('Prep', 'Draw with the pen, each move', prepPen.move);
      note('Prep', 'Lift the pen', prepPen.lift);
      note('Prep', 'Turn the page', await costOf(bench, (go) => page.keyboard.press(go % 2 === 0 ? 'ArrowRight' : 'ArrowLeft')));
      await page.keyboard.press('ArrowLeft');
      await expect(counter(page)).toHaveText('1 / 4');

      // What is stored about a second after any change: the whole lesson, in the browser.
      // Fixed wait (app clock): `settle` sits through the app’s wait before it stores a copy, in a full run, so that the storing does not land in what is measured next.
      await settle(page);
      const idle = await busyFor(chrome);
      // Fixed wait (time itself): what is measured is how busy Chrome is over this long.
      await page.waitForTimeout(STORING);
      const atRest = (await busyFor(chrome)) - idle;
      await page.keyboard.press('Meta+z');
      await drawn(page);
      const changed = await busyFor(chrome);
      // Fixed wait (time itself): what is measured is how busy Chrome is over this long.
      await page.waitForTimeout(STORING);
      note('Prep', 'Store the copy, a second after a change', (await busyFor(chrome)) - changed - atRest);
      await page.keyboard.press('Shift+Meta+z');

      // Teaching, on a page of class ink.
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(counter(page)).toHaveText('3 / 4');
      await teach(page);
      // Fixed wait (app clock): `settle` sits through the app’s wait before it stores a copy, in a full run, so that the storing does not land in what is measured next.
      await settle(page);
      note('Teach', 'Move the pointer over the ink, each move', (await dragCost(bench, [80, 300], [300, 200], { press: false })).move);
      await page.keyboard.press('b');
      const teachPen = await dragCost(bench, [80, 90], [300, 0]);
      note('Teach', 'Draw with the pen, each move', teachPen.move);
      note('Teach', 'Lift the pen', teachPen.lift);
      await page.keyboard.press('e');
      const rubber = await dragCost(bench, [80, 84], [300, 0]);
      note('Teach', 'Rub out, each move', rubber.move);
      note('Teach', 'Lift the eraser', rubber.lift);
      await page.keyboard.press('v');
      const button = await onScreen(page, [115, 57]);
      note('Teach', 'Tap a button', await costOf(bench, () => page.mouse.click(...button)));
      note('Teach', 'Turn the page', await costOf(bench, (go) => page.keyboard.press(go % 2 === 0 ? 'ArrowRight' : 'ArrowLeft')));
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(counter(page)).toHaveText('1 / 4');
    }
    await chrome.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    rows.push({ strokes: count, slowdown: 1, mode: 'Prep', action: 'The tool builds the lesson (whole seconds, not thousandths)', ms: building / 1000 });
    // Every action was measured, and each took some time and not none.
    expect(rows.filter((row) => row.strokes === count).every((row) => Number.isFinite(row.ms))).toBe(true);
    expect(rows.filter((row) => row.strokes === count && row.slowdown === 1)).toHaveLength(16);
  });
}

test.afterAll(() => {
  if (rows.length === 0) return;
  const columns = SLOWDOWNS.flatMap((slowdown) => SIZES.map((strokes) => ({ slowdown, strokes })));
  const heading = (column: (typeof columns)[number]): string => `${column.strokes}${column.slowdown === 1 ? '' : `, ${column.slowdown}x slower`}`;
  const actions = [...new Map(rows.map((row) => [`${row.mode}|${row.action}`, row])).values()];
  const cell = (row: Row, column: (typeof columns)[number]): string => {
    const found = rows.find(
      (each) => each.mode === row.mode && each.action === row.action && each.strokes === column.strokes && each.slowdown === column.slowdown,
    );
    return found ? found.ms.toFixed(1) : '';
  };
  const lines = [
    `Main thread busy, in thousandths of a second, by strokes on the page. A frame is 16.7.`,
    `${cpus()[0]?.model ?? 'Unknown processor'}, ${process.platform}. The middle of ${REPEATS} goes.`,
    '',
    `| Mode | Action | ${columns.map(heading).join(' | ')} |`,
    `| --- | --- | ${columns.map(() => '---:').join(' | ')} |`,
    ...actions.map((row) => `| ${row.mode} | ${row.action} | ${columns.map((column) => cell(row, column)).join(' | ')} |`),
  ];
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}speed.md`, `${lines.join('\n')}\n`);
  writeFileSync(`${outDir}speed.json`, `${JSON.stringify(rows, null, 2)}\n`);
  console.log(`\n${lines.join('\n')}\n\nSaved to ${outDir}speed.md, beside the lessons measured.\n`);
});
