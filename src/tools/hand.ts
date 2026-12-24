import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool } from './types';

/**
 * The Hand tool. A drag scrolls the page, the way a finger would: a portrait
 * page down and up, and a page that is zoomed every way. It is there because
 * with the pen active a drag draws, so the pen cannot also be what scrolls.
 * A drag with Space held is one of these too, whatever the tool: see the
 * workbench.
 */
export class HandTool implements Tool {
  readonly #view: PageView;

  constructor(view: PageView) {
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture {
    const viewport = this.#view.viewport;
    const { clientX: startX, clientY: startY } = pointer;
    const { scrollLeft: startLeft, scrollTop: startTop } = viewport;
    viewport.classList.add('is-panning');
    const letGo = (): void => viewport.classList.remove('is-panning');

    return {
      move(event) {
        viewport.scrollTo(startLeft - (event.clientX - startX), startTop - (event.clientY - startY));
      },
      up: letGo,
      // The page stays wherever it has been scrolled to.
      cancel: letGo,
    };
  }
}
