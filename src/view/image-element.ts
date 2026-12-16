import type { ImageObject } from '../format';
import { cropOf, mirroredAcross } from '../model';
import { createObjectElement } from './object-element';
import type { PictureSources } from './picture-sources';

/**
 * Makes the element for a picture, to be placed in the page surface:
 *
 *   div.op-image   the box the picture fills, which takes the clicks
 *   └── img        the picture's file, stretched to the box, and mirrored in it if the picture is.
 *                  Of a cropped picture, the whole of it, with only the part that shows in the box
 *
 * The `img` is there only while there is a file to draw. Without one the box
 * is marked `is-empty`, and shows as a plain box of the picture's size.
 */
export function createImageElement(): HTMLDivElement {
  return createObjectElement('op-image');
}

/**
 * Puts a picture's element where the picture is, at its size, and points it
 * at the picture's file. Its angle is drawn by the object layer, which turns
 * the box. A picture that is mirrored is marked so, each way by itself, and
 * the page's stylesheet mirrors the file inside the box: so it is mirrored
 * in its own box first, and turned with the box after.
 *
 * A picture that is cropped is marked so too, with the part of it that shows
 * given to the stylesheet as fractions. The box is that part's, so the whole
 * file is drawn as much bigger than the box as it takes for the part to fill
 * it, and the box shows no more than itself. All of that is in proportion to
 * the box, so a crop is drawn the same at any size and in any copy of this
 * element.
 */
export function styleImage(element: HTMLElement, image: ImageObject, sources: PictureSources): void {
  element.style.left = `${image.x}px`;
  element.style.top = `${image.y}px`;
  element.style.width = `${image.width}px`;
  element.style.height = `${image.height}px`;
  const mirrored = mirroredAcross(image);
  element.classList.toggle('is-mirrored-across', mirrored.includes('horizontal'));
  element.classList.toggle('is-mirrored-down', mirrored.includes('vertical'));
  const crop = cropOf(image);
  element.classList.toggle('is-cropped', crop !== null);
  for (const part of ['x', 'y', 'width', 'height'] as const) {
    if (crop) element.style.setProperty(`--op-crop-${part}`, String(crop[part]));
    else element.style.removeProperty(`--op-crop-${part}`);
  }

  // The same file as before is left as it is, so that a move or a resize does not load it again.
  if (element.dataset.asset === image.asset) return;
  element.dataset.asset = image.asset;
  showFile(element, image, sources);
}

/**
 * Looks again for the file of a picture that was drawn empty because the
 * lesson did not have it. A lesson's files can arrive without the picture
 * changing: the same picture added again, or pasted from a lesson that has
 * it. So this is asked every time the page is drawn, and does nothing for a
 * picture that has its file, or whose file is there and could not be drawn.
 */
export function findImageFile(element: HTMLElement, image: ImageObject, sources: PictureSources): void {
  if (element.dataset.missing !== undefined && sources.addressOf(image.asset) !== null) showFile(element, image, sources);
}

/** Points a picture's element at its file, or marks it empty if there is none to draw. */
function showFile(element: HTMLElement, image: ImageObject, sources: PictureSources): void {
  element.querySelector('img')?.remove();
  const address = sources.addressOf(image.asset);
  element.classList.toggle('is-empty', address === null);
  // Marked as missing, apart from empty: a file that is there and is no picture is not looked for again.
  if (address === null) element.dataset.missing = '';
  else delete element.dataset.missing;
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
