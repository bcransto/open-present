import { LAYERS } from '../format';
import type { LayerName, LessonObject, Page } from '../format';

/**
 * A page's objects in the order they are drawn, bottom first: by layer (Base,
 * Middle, Upper, Class), then by `z` within the layer. Objects with the same
 * `z` keep the order they have in the file.
 */
export function drawOrder<T extends LessonObject>(objects: readonly T[]): T[] {
  return objects
    .map((object, index) => ({ object, index }))
    .sort(
      (a, b) =>
        LAYERS.indexOf(a.object.layer) - LAYERS.indexOf(b.object.layer) ||
        a.object.z - b.object.z ||
        a.index - b.index,
    )
    .map(({ object }) => object);
}

/** The `z` that puts a new object on top of everything else in a layer. */
export function nextZ(page: Page, layer: LayerName): number {
  const inLayer = page.objects.filter((object) => object.layer === layer);
  return inLayer.length === 0 ? 0 : Math.max(...inLayer.map((object) => object.z)) + 1;
}
