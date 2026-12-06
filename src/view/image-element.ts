import type { ImageObject } from '../format';
import { createObjectElement } from './object-element';
import type { PictureSources } from './picture-sources';

/**
 * Makes the element for a picture, to be placed in the page surface:
 *
 *   div.op-image   the box the picture fills, which takes the clicks
 *   └── img        the picture's file, stretched to the box
 *
 * The `img` is there only while there is a file to draw. Without one the box
 * is marked `is-empty`, and shows as a plain box of the picture's size.
 */
export function createImageElement(): HTMLDivElement {
  return createObjectElement('op-image');
}

/**
 * Puts a picture's element where the picture is, at its size, and points it
 * at the picture's file. Its angle is drawn by the object layer.
 */
export function styleImage(element: HTMLElement, image: ImageObject, sources: PictureSources): void {
  element.style.left = `${image.x}px`;
  element.style.top = `${image.y}px`;
  element.style.width = `${image.width}px`;
  element.style.height = `${image.height}px`;

  // The same file as before is left as it is, so that a move or a resize does not load it again.
  if (element.dataset.asset === image.asset) return;
  element.dataset.asset = image.asset;
  element.querySelector('img')?.remove();
  const address = sources.addressOf(image.asset);
  element.classList.toggle('is-empty', address === null);
  if (address === null) return;

  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  // Drawn in the same breath as the rest of the page, not a moment after it.
  img.decoding = 'sync';
  // A file that turns out not to be a picture leaves the empty box.
  img.addEventListener('error', () => {
    if (!img.isConnected) return;
    img.remove();
    element.classList.add('is-empty');
  });
  img.src = address;
  element.append(img);
}
