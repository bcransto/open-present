import type { ImageObject } from '../format';
import { createObjectElement } from './object-element';

/**
 * Makes the element for a picture, to be placed in the page surface:
 *
 *   div.op-image   the box the picture fills, which takes the clicks
 */
export function createImageElement(): HTMLDivElement {
  return createObjectElement('op-image');
}

/** Puts a picture's element where the picture is, at its size. Its angle is drawn by the object layer. */
export function styleImage(element: HTMLElement, image: ImageObject): void {
  element.style.left = `${image.x}px`;
  element.style.top = `${image.y}px`;
  element.style.width = `${image.width}px`;
  element.style.height = `${image.height}px`;
  // Until its file is drawn, it shows as an empty box of its size.
  element.classList.add('is-empty');
}
