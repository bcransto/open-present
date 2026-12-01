import type { PageView } from '../view/page-view';
import type { PagePointer, Tool } from './types';

/**
 * The Hand tool. A drag scrolls a portrait page, the way a finger would. It is
 * there because with the pen active a drag draws, so the pen cannot also be
 * what scrolls.
 */
export class HandTool implements Tool {
  readonly #view: PageView;
  #stop: (() => void) | null = null;

  constructor(view: PageView) {
    this.#view = view;
  }

  pointerDown(pointer: PagePointer): void {
    this.cancel();
    const viewport = this.#view.viewport;
    const startY = pointer.clientY;
    const startScroll = viewport.scrollTop;
    viewport.classList.add('is-panning');

    const onMove = (event: PointerEvent): void => {
      if (event.pointerId === pointer.pointerId) viewport.scrollTop = startScroll - (event.clientY - startY);
    };
    const onEnd = (event: PointerEvent): void => {
      if (event.pointerId === pointer.pointerId) this.cancel();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    this.#stop = () => {
      viewport.classList.remove('is-panning');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }

  cancel(): void {
    this.#stop?.();
    this.#stop = null;
  }
}
