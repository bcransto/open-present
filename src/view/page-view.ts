import type { AssetMap, Page } from '../format';
import { PAGE_GUTTER, fitPage } from './fit';
import { PdfBackground } from './pdf-background';
import './page-view.css';

/**
 * Shows one page at a time inside a host element, sized by the fit rules and
 * refitted whenever the host changes size. Plain DOM, no framework.
 *
 *   host
 *   └── .op-viewport   scrolls a portrait page
 *       └── .op-page   the sheet, in CSS pixels
 *           ├── canvas.op-background   the PDF page, in device pixels
 *           └── .op-surface            the page's coordinate space, in PDF points
 */
export class PageView {
  readonly #viewport: HTMLDivElement;
  readonly #sheet: HTMLDivElement;
  readonly #surface: HTMLDivElement;
  readonly #background: PdfBackground;
  readonly #resizeObserver: ResizeObserver;
  #stopWatchingPixelRatio = (): void => {};
  #page: Page | null = null;
  #assets: AssetMap = new Map();

  constructor(host: HTMLElement) {
    this.#viewport = document.createElement('div');
    this.#viewport.className = 'op-viewport';
    this.#viewport.style.padding = `${PAGE_GUTTER}px`;

    this.#sheet = document.createElement('div');
    this.#sheet.className = 'op-page';
    this.#sheet.hidden = true;

    this.#surface = document.createElement('div');
    this.#surface.className = 'op-surface';

    this.#sheet.append(this.#surface);
    this.#viewport.append(this.#sheet);
    host.append(this.#viewport);

    this.#background = new PdfBackground(this.#sheet);
    this.#resizeObserver = new ResizeObserver(() => this.#layout());
    this.#resizeObserver.observe(this.#viewport);
    this.#watchPixelRatio();
  }

  /**
   * Shows a page. Call it again after the page changes to redraw it.
   *
   * @param assets the lesson's assets, which hold the PDF behind the page
   */
  show(page: Page, assets: AssetMap): void {
    const turned = this.#page?.id !== page.id || this.#assets !== assets;
    this.#page = page;
    this.#assets = assets;
    this.#sheet.hidden = false;
    this.#sheet.dataset.pageId = page.id;
    this.#layout();
    if (turned) this.#viewport.scrollTop = 0;
  }

  destroy(): void {
    this.#resizeObserver.disconnect();
    this.#stopWatchingPixelRatio();
    this.#background.destroy();
    this.#viewport.remove();
  }

  #layout(): void {
    const page = this.#page;
    if (!page) return;
    const [pageWidth, pageHeight] = page.size;

    // The mode depends only on the page's shape. Set it before measuring,
    // because it decides whether room is kept for a scrollbar.
    const mode = fitPage(page.size, [0, 0]).mode;
    this.#viewport.dataset.fit = mode;

    const fit = fitPage(page.size, [this.#viewport.clientWidth, this.#viewport.clientHeight]);
    this.#sheet.style.width = `${fit.width}px`;
    this.#sheet.style.height = `${fit.height}px`;
    this.#surface.style.width = `${pageWidth}px`;
    this.#surface.style.height = `${pageHeight}px`;
    this.#surface.style.transform = `scale(${fit.scale})`;

    this.#background.update(page.background, this.#assets, fit.width, fit.height);
  }

  /**
   * Redraws when the screen's pixel density changes, as it does when the window
   * moves from a Retina display to a classroom panel. Nothing else reports it.
   */
  #watchPixelRatio(): void {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    const onChange = (): void => {
      this.#layout();
      this.#watchPixelRatio();
    };
    query.addEventListener('change', onChange, { once: true });
    this.#stopWatchingPixelRatio = () => query.removeEventListener('change', onChange);
  }
}
