/**
 * Makes the outer element for something drawn as an object: a text box, a
 * shape, a stroke of permanent ink or a picture, and the stand-ins for one that is being
 * typed or drawn. Each carries the class `op-object` and its own kind's class
 * beside it, so a style that is the same for every kind is written once.
 */
export function createObjectElement(kindClass: 'op-text' | 'op-shape' | 'op-ink' | 'op-image' | 'op-polygon'): HTMLDivElement {
  const element = document.createElement('div');
  element.className = `op-object ${kindClass}`;
  return element;
}
