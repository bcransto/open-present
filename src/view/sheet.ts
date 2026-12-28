import type { AssetMap, Page } from '../format';
import { classInkOn } from '../model';
import type { TextMeasurer } from '../model';
import type { Size } from './fit';
import { InkLayer } from './ink-element';
import { ObjectLayer } from './object-layer';
import type { ObjectLayerState } from './object-layer';
import { PdfDocuments } from './pdf';
import { PdfBackground } from './pdf-background';
import { PictureSources } from './picture-sources';
import { createTextRuler } from './text-box';
import type { TextRuler } from './text-box';
import './page-view.css';

/**
 * A lesson's files as they are held to be drawn: each PDF opened once, and
 * each picture given one address. A sheet has its own unless it is given
 * these, which is how many sheets of one lesson, up at once, read each file
 * once between them. Whoever makes them lets go of them, after the sheets.
 */
export class DrawnFiles {
  readonly pdfs = new PdfDocuments();
  readonly pictures = new PictureSources();

  release(): void {
    this.pdfs.clear();
    this.pictures.clear();
  }
}

/**
 * One page drawn on a sheet of paper, standing still: its PDF background, its
 * objects and its class ink, at a size it is told. It is the whole of what a
 * page looks like, and nothing of what is done to one: no zoom or scrolling,
 * no handles, no cover, no pointer. Whatever shows a page draws it with this,
 * so that a page is drawn one way: the page area, which adds all of those
 * round it (`PageView`), and a sheet that is printed.
 *
 *   .op-page   the sheet, in CSS pixels
 *   ├── canvas.op-background   the PDF page, in device pixels (an `img` once it is kept as a picture)
 *   └── .op-surface            the page's coordinate space, in PDF points
 *       ├── svg.op-class-ink   class ink, above every object, and not among them
 *       └── .op-object …       the page's objects, each also .op-text, .op-shape, .op-ink, .op-image or .op-polygon
 */
export class Sheet {
  /** The sheet of paper. Whoever makes the sheet puts this where it is to be seen. */
  readonly element: HTMLDivElement;
  /** The page's coordinate space, where its objects are drawn. */
  readonly surface: HTMLDivElement;
  readonly objects: ObjectLayer;
  /** The page's class ink. */
  readonly ink: InkLayer;
  /** Measures text as it is drawn here, which only the sheet that draws it can do. */
  readonly ruler: TextRuler;
  /** How big a saved text box is when drawn here. This is what the model asks for. */
  readonly measureText: TextMeasurer;

  readonly #background: PdfBackground;

  /** @param files the lesson's files as held for several sheets at once. Left out, the sheet holds its own. */
  constructor(files?: DrawnFiles) {
    this.element = document.createElement('div');
    this.element.className = 'op-page';

    this.surface = document.createElement('div');
    this.surface.className = 'op-surface';
    this.element.append(this.surface);

    this.ruler = createTextRuler(this.element);
    this.measureText = this.ruler.measureText;
    this.objects = new ObjectLayer(this.surface, this.measureText, files?.pictures);
    this.ink = new InkLayer(this.surface);
    this.#background = new PdfBackground(this.element, files?.pdfs);
  }

  /**
   * Sizes the sheet for a page, and asks for the page's PDF background at
   * that size. The page's own space stays in points, and is brought to the
   * sheet's size as a whole.
   *
   * @param assets the lesson's files, which hold the PDF behind the page
   * @param size how big the sheet is, in CSS pixels
   * @param scale CSS pixels per PDF point at that size
   * @param density how many pixels the background is drawn with to the CSS pixel: the screen's own, unless it is for paper
   */
  layOut(page: Page, assets: AssetMap, size: Size, scale: number, density = window.devicePixelRatio): void {
    const [pageWidth, pageHeight] = page.size;
    const [width, height] = size;
    this.element.style.width = `${width}px`;
    this.element.style.height = `${height}px`;
    this.surface.style.width = `${pageWidth}px`;
    this.surface.style.height = `${pageHeight}px`;
    this.surface.style.transform = `scale(${scale})`;
    this.surface.style.setProperty('--op-scale', String(scale));
    this.#background.update(page.background, assets, width, height, density);
  }

  /**
   * Draws a page's objects and its class ink. Call it again after anything
   * about the page changes: only what is different is touched.
   *
   * @param assets the lesson's files, which hold the pictures on the page
   */
  draw(page: Page, assets: AssetMap, state: ObjectLayerState): void {
    this.objects.render(page, assets, state);
    this.ink.render(classInkOn(page));
  }

  /** Takes away everything drawn of a page's objects and ink, for when another page is shown. */
  clear(): void {
    this.objects.clear();
    this.ink.clear();
  }

  /**
   * Resolves once the page last drawn is fully drawn: its fonts are loaded,
   * its pictures have their files drawn, and its PDF background, if it has
   * one, is on the sheet at the size it is now. Rejects if the background
   * could not be drawn. Until then a picture of the sheet could be of a page
   * half drawn.
   */
  async ready(): Promise<void> {
    await document.fonts.ready;
    await this.objects.picturesReady();
    await this.#background.whenDrawn();
  }

  /**
   * Resolves once the background, if the page has one, is held as a picture
   * of itself and no longer as a drawing. For a sheet that is drawn once and
   * kept with many others: see `PdfBackground.keepAsPicture`.
   */
  keepBackgroundAsPicture(): Promise<void> {
    return this.#background.keepAsPicture();
  }

  /** Lets go of everything, for when the sheet is done with. Whoever put the sheet somewhere takes it away. */
  destroy(): void {
    this.#background.destroy();
    this.objects.destroy();
  }
}
