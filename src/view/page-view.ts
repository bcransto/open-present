import type { Page } from '../format';
import { PAGE_GUTTER, fitPage } from './fit';
import './page-view.css';

/**
 * Shows one page at a time inside a host element, sized by the fit rules and
 * refitted whenever the host changes size. Plain DOM, no framework.
 *
 *   host
 *   └── .op-viewport   scrolls a portrait page
 *       └── .op-page   the sheet, in CSS pixels
 *           └── .op-surface   the page's coordinate space, in PDF points
 */
export class PageView {
  readonly #viewport: HTMLDivElement;
  readonly #sheet: HTMLDivElement;
  readonly #surface: HTMLDivElement;
  readonly #resizeObserver: ResizeObserver;
  #page: Page | null = null;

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

    this.#resizeObserver = new ResizeObserver(() => this.#layout());
    this.#resizeObserver.observe(this.#viewport);
  }

  /** Shows a page. Call it again after the page changes to redraw it. */
  show(page: Page): void {
    const turned = this.#page?.id !== page.id;
    this.#page = page;
    this.#sheet.hidden = false;
    this.#sheet.dataset.pageId = page.id;
    this.#layout();
    if (turned) this.#viewport.scrollTop = 0;
  }

  destroy(): void {
    this.#resizeObserver.disconnect();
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
  }
}
