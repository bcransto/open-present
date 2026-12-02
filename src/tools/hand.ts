import type { PageView } from '../view/page-view';
import type { Gesture, PagePointer, Tool } from './types';

/**
 * The Hand tool. A drag scrolls a portrait page, the way a finger would. It is
 * there because with the pen active a drag draws, so the pen cannot also be
 * what scrolls.
 */
export class HandTool implements Tool {
  readonly #view: PageView;

  constructor(view: PageView) {
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): Gesture {
    const viewport = this.#view.viewport;
    const startY = pointer.clientY;
    const startScroll = viewport.scrollTop;
    viewport.classList.add('is-panning');
    const letGo = (): void => viewport.classList.remove('is-panning');

    return {
      move(event) {
        viewport.scrollTop = startScroll - (event.clientY - startY);
      },
      up: letGo,
      // The page stays wherever it has been scrolled to.
      cancel: letGo,
    };
  }
}
