import type { PrintChoices, PrintedSheet } from '../model';
import { PAPER_PIXELS_PER_INCH } from '../view/fit';
import { DrawnFiles, Sheet } from '../view/sheet';
import type { Session } from './session.svelte';
import './print.css';

/** CSS pixels to a point: a point is a 72nd of an inch, and a CSS pixel a 96th. */
const PIXELS_PER_POINT = 96 / 72;

/** How many pixels a PDF background is drawn with to the CSS pixel, for paper. */
const PAPER_DENSITY = PAPER_PIXELS_PER_INCH / 96;

/** What the browser's own Print is given, since a lesson cannot be made ready for it in time. */
const PRINTED_INSTEAD = 'To print this lesson, use File > Print in OpenPresent.';

/** What is up for a printer: the block, the sheets in it, and the lesson's files as they all draw from them. */
interface Up {
  block: HTMLDivElement;
  sheets: Sheet[];
  files: DrawnFiles;
}

/**
 * Prints the lesson, which on a Mac is also how it is saved as a PDF.
 *
 * A printer is sent a block of the app's own document, `.op-print`, which
 * print.css shows to a printer and to nothing else: a sheet for each page
 * printed, each drawn by what draws a page in the window (`Sheet`), so that
 * text, shapes and ink are printed as outlines and not as a picture of them.
 * The browser's own Print window is then asked for. What goes on the sheets
 * is the model's to say (`sheetsToPrint`).
 *
 * A lesson can be sixty pages over a PDF, all up at once. So its sheets
 * are made one at a time, they read each PDF and each picture file once
 * between them, and each PDF page is drawn at paper's sharpness and then
 * kept as a picture, which is a small part of what its drawing holds.
 *
 * The block is made ready first, and that waits for pictures and PDF pages
 * to be drawn. The browser's Print, asked for from its own menu, does not
 * wait: it tells the page (`beforeprint`) and prints what is there the
 * moment that returns. So it is given one line that says where the app's
 * Print is, in place of a lesson half drawn.
 *
 * While the browser's Print window is open the page is stopped: nothing
 * of the app runs until it is closed. So the lesson is stored first, as it
 * is when the window is hidden. Printing changes nothing in the lesson.
 */
export class LessonPrinter {
  readonly #session: Session;
  readonly #storeFirst: () => Promise<void>;
  #up: Up | null = null;
  /** Stops the sheets that are being made ready, while they are. */
  #stopMaking: (() => void) | null = null;
  /** True while the browser's Print is being asked for from here, which in Chrome is for as long as its window is open. */
  #asking = false;

  /** @param storeFirst stores what the window holds, and resolves once it is stored */
  constructor(session: Session, storeFirst: () => Promise<void>) {
    this.#session = session;
    this.#storeFirst = storeFirst;
  }

  /**
   * Listens for the browser's Print window opening and closing, however it
   * was asked for. Returns a function that stops listening.
   */
  listen(): () => void {
    // Chrome says this before `window.print` returns, so a Print asked for from here is known by that. Any other
    // starts from nothing, whatever was up: sheets still being made, or those of a Print before that the browser
    // never said was over. It gets the line.
    const before = (): void => {
      if (this.#asking) return;
      this.stop();
      this.#putUp().block.append(Object.assign(document.createElement('p'), { textContent: PRINTED_INSTEAD }));
    };
    const after = (): void => this.stop();
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      this.stop();
    };
  }

  /**
   * Makes the sheets ready for a printer, one after another, and resolves
   * once every one is fully drawn. Whatever was up before is taken down: a
   * lesson printed again starts afresh.
   *
   * @param progress told before each sheet is made, with how many are ready and how many there are to be
   * @returns `false` if it was stopped meanwhile, by `stop` or by the browser's own Print, and nothing of it is then up
   */
  async makeReady(choices: PrintChoices, progress: (ready: number, of: number) => void): Promise<boolean> {
    this.stop();
    const session = this.#session;
    const planned = session.sheetsToPrint(choices);
    const assets = session.assets;
    const up = this.#putUp();
    up.block.append(paperRules(planned));
    let stopped = false;
    this.#stopMaking = () => (stopped = true);
    for (const [index, sheet] of planned.entries()) {
      progress(index, planned.length);
      const drawn = new Sheet(up.files);
      up.sheets.push(drawn);
      drawn.element.classList.add('op-cut-at-edge');
      drawn.element.style.page = paperName(sheet.paper);
      up.block.append(drawn.element);
      const [width, height] = sheet.paper;
      drawn.layOut(sheet.page, assets, [width * PIXELS_PER_POINT, height * PIXELS_PER_POINT], PIXELS_PER_POINT, PAPER_DENSITY);
      // As while teaching: nothing selected, nothing faint, and each object as far from its place as the page has it moved.
      drawn.draw(sheet.page, assets, { selection: [], editingId: null, teaching: true, hidden: sheet.hidden, highlightId: null, locks: 'kept' });
      // A background that cannot be drawn leaves its sheet white, as it leaves the page in the window, and the rest is printed.
      await drawn.ready().catch(() => {});
      await drawn.keepBackgroundAsPicture();
      if (stopped) return false;
    }
    await this.#storeFirst();
    if (stopped) return false;
    this.#stopMaking = null;
    return true;
  }

  /** Stops sheets that are being made ready, and takes down whatever is up. */
  stop(): void {
    this.#stopMaking?.();
    this.#stopMaking = null;
    this.#takeDown();
  }

  /**
   * Asks for the browser's Print window, to print what `makeReady` has put
   * up. In Chrome this does not return until that window is closed, by Print
   * or by Cancel, and the block is taken down as it closes.
   */
  ask(): void {
    this.#asking = true;
    try {
      window.print();
    } finally {
      this.#asking = false;
    }
  }

  #putUp(): Up {
    const block = document.createElement('div');
    block.className = 'op-print';
    document.body.append(block);
    this.#up = { block, sheets: [], files: new DrawnFiles() };
    return this.#up;
  }

  #takeDown(): void {
    const up = this.#up;
    if (!up) return;
    this.#up = null;
    for (const sheet of up.sheets) sheet.destroy();
    up.files.release();
    up.block.remove();
  }
}

/** The name of the paper of a size, for the style sheet: each size printed has paper of its own. */
function paperName(paper: PrintedSheet['paper']): string {
  return `op-paper-${paper.map((side) => String(side).replace('.', '_')).join('x')}`;
}

/**
 * The rules that give each sheet paper of its own page's size, with no
 * margin: a lesson can mix pages of several shapes. The size is given in the
 * very numbers the sheet is laid out with, so that a sheet is not a hair
 * bigger than its paper and run over on to the next.
 */
function paperRules(sheets: readonly PrintedSheet[]): HTMLStyleElement {
  const rules = new Map(sheets.map(({ paper }) => [paperName(paper), `@page ${paperName(paper)} { size: ${paper[0] * PIXELS_PER_POINT}px ${paper[1] * PIXELS_PER_POINT}px; margin: 0; }`]));
  return Object.assign(document.createElement('style'), { textContent: [...rules.values()].join('\n') });
}
