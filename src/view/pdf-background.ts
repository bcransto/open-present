import type { AssetMap, PageBackground } from '../format';
import { backingSize } from './fit';
import { PdfDocuments } from './pdf';

/** How long the page must hold a size before it is redrawn at that size, in ms. */
const RESIZE_DELAY = 150;

interface Target {
  asset: string;
  pdfPage: number;
  bytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

/**
 * Draws a page's PDF background onto a canvas inside the sheet, one canvas
 * pixel for each screen pixel, so it is sharp at any size. It is drawn from
 * the original PDF each time, never from a stored picture.
 *
 * While the window is being resized the last drawing is stretched to fit, and
 * a sharp one replaces it once the size settles.
 */
export class PdfBackground {
  readonly #sheet: HTMLElement;
  readonly #documents = new PdfDocuments();
  #assets: AssetMap | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #target: Target | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up whenever what should be on screen changes, so a slow drawing can tell it is stale. */
  #generation = 0;
  #cancelDrawing: (() => void) | null = null;
  /** The latest drawing asked for, from when it was asked for until it is up, has failed or was overtaken. */
  #work: Promise<void> = Promise.resolve();
  /** Ends the wait for a drawing that was put off and then overtaken before it began. */
  #giveUpWaiting: (() => void) | null = null;
  /** Why the background asked for could not be drawn, if it could not. */
  #failure: unknown = null;

  constructor(sheet: HTMLElement) {
    this.#sheet = sheet;
  }

  /**
   * Says what the background should be now.
   *
   * @param width the sheet's width on screen, in CSS pixels
   * @param height the sheet's height on screen, in CSS pixels
   */
  update(background: PageBackground | null, assets: AssetMap, width: number, height: number): void {
    if (assets !== this.#assets) {
      // A different lesson is open. Let go of the last one's PDFs.
      this.#documents.clear();
      this.#assets = assets;
      this.#target = null;
    }

    const bytes = background ? assets.get(background.asset) : undefined;
    if (!background || !bytes) {
      // A blank page, or a lesson file that has lost this PDF.
      this.#clear();
      return;
    }

    const [pixelWidth, pixelHeight] = backingSize(width, height, window.devicePixelRatio);
    const previous = this.#target;
    const target: Target = { asset: background.asset, pdfPage: background.pdfPage, bytes, pixelWidth, pixelHeight };
    const samePage = previous?.asset === target.asset && previous.pdfPage === target.pdfPage;
    if (samePage && previous.pixelWidth === pixelWidth && previous.pixelHeight === pixelHeight) return;

    this.#stopPending();
    this.#target = target;
    if (samePage) {
      // Only the size changed. Keep the old drawing up until the size settles.
      this.#work = new Promise((done) => {
        this.#giveUpWaiting = done;
        this.#timer = setTimeout(() => void this.#draw(target).then(done), RESIZE_DELAY);
      });
    } else {
      // Another page. The old drawing would be wrong, so take it down now.
      this.#removeCanvas();
      this.#work = this.#draw(target);
    }
  }

  /**
   * Resolves once the background last asked for is on the sheet, or there is
   * none to draw. Rejects if it could not be drawn.
   */
  async whenDrawn(): Promise<void> {
    // Something newer may be asked for while waiting. Wait for that instead.
    let generation: number;
    do {
      generation = this.#generation;
      await this.#work;
    } while (generation !== this.#generation);
    if (this.#failure) throw this.#failure;
  }

  destroy(): void {
    this.#clear();
    this.#documents.clear();
  }

  #clear(): void {
    this.#stopPending();
    this.#target = null;
    this.#removeCanvas();
  }

  #stopPending(): void {
    clearTimeout(this.#timer);
    this.#giveUpWaiting?.();
    this.#giveUpWaiting = null;
    this.#failure = null;
    this.#generation++;
    this.#cancelDrawing?.();
    this.#cancelDrawing = null;
  }

  #removeCanvas(): void {
    this.#canvas?.remove();
    this.#canvas = null;
  }

  async #draw(target: Target): Promise<void> {
    const generation = this.#generation;
    const stale = (): boolean => generation !== this.#generation;
    try {
      const pdf = await this.#documents.get(target.asset, target.bytes);
      const page = await pdf.getPage(target.pdfPage);
      if (stale()) return;

      const canvas = document.createElement('canvas');
      canvas.className = 'op-background';
      canvas.width = target.pixelWidth;
      canvas.height = target.pixelHeight;

      const scale = target.pixelWidth / page.getViewport({ scale: 1 }).width;
      const task = page.render({ canvas, viewport: page.getViewport({ scale }) });
      this.#cancelDrawing = () => task.cancel();
      await task.promise;
      if (stale()) return;

      this.#cancelDrawing = null;
      this.#removeCanvas();
      this.#sheet.prepend(canvas);
      this.#canvas = canvas;
    } catch (error) {
      // A drawing that was overtaken is cancelled on purpose. Anything else is
      // a real failure: leave the page white and say why in the console.
      if (stale()) return;
      this.#failure = error;
      console.error(`Could not draw the background of PDF page ${target.pdfPage}.`, error);
    }
  }
}
