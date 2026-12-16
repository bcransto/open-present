import { CROP_HANDLES, cropHandleAt } from '../model';
import type { Axis, CropHandle, CropSides, WholePicture } from '../model';
import { cursorFor } from './overlay';

/**
 * A picture being cropped, as it is shown on the page: the whole of it where
 * it would be with nothing cropped away, with what does not show dimmed, and
 * black handles on the corners and sides of the part that does. It stands in
 * for the picture's own element, which steps aside meanwhile.
 *
 *   div.op-crop            the whole picture's box, turned as the picture is
 *   ├── img                the picture's file, mirrored if the picture is
 *   ├── .op-crop-shade     what dims it, with a hole where the part that shows is
 *   └── .op-crop-shows     that part, which holds the handles
 *
 * All of it is placed in points of the page, in the whole picture's own
 * frame, so it needs no placing again when the page is drawn another size.
 */
export class CropFrame {
  readonly element: HTMLDivElement;
  readonly #whole: WholePicture;
  readonly #shade: HTMLDivElement;
  readonly #shows: HTMLDivElement;
  readonly #handles = new Map<CropHandle, HTMLDivElement>();

  /**
   * @param file the picture's file as the page has it drawn, of which this shows a copy
   * @param mirrored the ways the picture is drawn mirrored
   */
  constructor(surface: HTMLElement, whole: WholePicture, file: HTMLImageElement, mirrored: readonly Axis[]) {
    this.#whole = whole;
    this.element = part('op-crop');
    this.element.style.left = `${whole.corner[0]}px`;
    this.element.style.top = `${whole.corner[1]}px`;
    this.element.style.width = `${whole.width}px`;
    this.element.style.height = `${whole.height}px`;
    if (whole.rotation !== 0) this.element.style.rotate = `${whole.rotation}deg`;
    // It takes the keyboard while it is here, so that a key is not some button's that was pressed before.
    this.element.tabIndex = -1;
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Crop picture');

    const picture = file.cloneNode() as HTMLImageElement;
    picture.style.scale = `${mirrored.includes('horizontal') ? -1 : 1} ${mirrored.includes('vertical') ? -1 : 1}`;
    this.#shade = part('op-crop-shade');
    this.#shows = part('op-crop-shows');
    for (const name of CROP_HANDLES) {
      const handle = part('op-crop-handle');
      handle.dataset.handle = name;
      handle.style.cursor = cursorFor(name, whole.rotation);
      this.#handles.set(name, handle);
      this.#shows.append(handle);
    }
    this.element.append(picture, this.#shade, this.#shows);
    this.show(whole.shows);
    surface.append(this.element);
    this.element.focus({ preventScroll: true });
  }

  /** Shows this part of the picture as the part that shows, with the handles on it. */
  show(shows: CropSides): void {
    const { left, top, right, bottom } = shows;
    const { width, height } = this.#whole;
    const style = this.#shows.style;
    style.left = `${left}px`;
    style.top = `${top}px`;
    style.width = `${right - left}px`;
    style.height = `${bottom - top}px`;
    // Round the whole picture and then round the part that shows, which leaves that out.
    const round = (l: number, t: number, r: number, b: number): string => [[l, t], [r, t], [r, b], [l, b], [l, t]].map(([x, y]) => `${x}px ${y}px`).join(', ');
    this.#shade.style.clipPath = `polygon(evenodd, ${round(0, 0, width, height)}, ${round(left, top, right, bottom)})`;
    for (const [name, handle] of this.#handles) {
      const [x, y] = cropHandleAt(shows, name);
      handle.style.left = `${x - left}px`;
      handle.style.top = `${y - top}px`;
    }
  }

  destroy(): void {
    this.element.remove();
  }
}

function part(name: string): HTMLDivElement {
  const element = document.createElement('div');
  element.className = name;
  return element;
}
