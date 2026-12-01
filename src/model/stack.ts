import { LAYERS, isInkObject, isShapeObject, isTextObject } from '../format';
import type { LayerName, LessonObject } from '../format';
import { drawOrder } from './order';

/** A new layer and place in it for one object. */
export interface StackPatch {
  id: string;
  layer: LayerName;
  z: number;
}

export type StackShift = 'front' | 'forward' | 'backward' | 'back';

/** The objects in a layer, top one first, which is how the layers panel lists them. */
export function stackOf(objects: readonly LessonObject[], layer: LayerName): LessonObject[] {
  return drawOrder(objects)
    .filter((object) => object.layer === layer)
    .reverse();
}

/** The patches that give each layer's objects the order listed, top first. Only what changes is included. */
function patchesFor(stacks: ReadonlyMap<LayerName, readonly LessonObject[]>): StackPatch[] {
  const patches: StackPatch[] = [];
  for (const [layer, stack] of stacks) {
    stack.forEach((object, fromTop) => {
      const z = stack.length - 1 - fromTop;
      if (object.layer !== layer || object.z !== z) patches.push({ id: object.id, layer, z });
    });
  }
  return patches;
}

/**
 * Moves objects to a place in a layer, keeping their order among themselves.
 * This is what dropping rows in the layers panel does.
 *
 * @param index where they go in the target layer, counted from the top among
 *   the objects that are not being moved: 0 puts them on top
 */
export function restack(
  objects: readonly LessonObject[],
  ids: readonly string[],
  layer: LayerName,
  index: number,
): StackPatch[] {
  const moving = new Set(ids);
  const moved = drawOrder(objects)
    .filter((object) => moving.has(object.id))
    .reverse();
  if (moved.length === 0) return [];

  // Only the layers something leaves or arrives in are renumbered.
  const stacks = new Map<LayerName, LessonObject[]>();
  for (const touched of new Set([layer, ...moved.map((object) => object.layer)])) {
    stacks.set(
      touched,
      stackOf(objects, touched).filter((object) => !moving.has(object.id)),
    );
  }
  const target = stacks.get(layer)!;
  target.splice(Math.min(Math.max(0, index), target.length), 0, ...moved);
  return patchesFor(stacks);
}

/** Moves objects up or down within their own layers: one place, or all the way. */
export function shiftInStack(
  objects: readonly LessonObject[],
  ids: readonly string[],
  shift: StackShift,
): StackPatch[] {
  const chosen = new Set(ids);
  const stacks = new Map<LayerName, LessonObject[]>();

  for (const layer of LAYERS) {
    const stack = stackOf(objects, layer);
    if (!stack.some((object) => chosen.has(object.id))) continue;
    const isChosen = (object: LessonObject | undefined): boolean => object !== undefined && chosen.has(object.id);
    const swap = (a: number, b: number): void => {
      [stack[a], stack[b]] = [stack[b]!, stack[a]!];
    };

    if (shift === 'front' || shift === 'back') {
      const picked = stack.filter(isChosen);
      const rest = stack.filter((object) => !isChosen(object));
      stacks.set(layer, shift === 'front' ? [...picked, ...rest] : [...rest, ...picked]);
      continue;
    }
    if (shift === 'forward') {
      // From the top down, so two chosen neighbours both move and neither jumps the other.
      for (let i = 1; i < stack.length; i++) if (isChosen(stack[i]) && !isChosen(stack[i - 1])) swap(i, i - 1);
    } else {
      for (let i = stack.length - 2; i >= 0; i--) if (isChosen(stack[i]) && !isChosen(stack[i + 1])) swap(i, i + 1);
    }
    stacks.set(layer, stack);
  }
  return patchesFor(stacks);
}

const SHAPE_NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' } as const;

/** What to call an object in the layers panel: its own words if it has any, else what it is. */
export function objectName(object: LessonObject): string {
  if (isTextObject(object)) {
    const firstLine = object.text.split('\n').find((line) => line.trim() !== '');
    return firstLine?.trim() ?? 'Text';
  }
  if (isShapeObject(object)) return object.label?.trim() || SHAPE_NAMES[object.shape];
  if (isInkObject(object)) return 'Ink';
  // A type from a newer build. Name it by its type, so it is not a mystery row.
  return object.type.charAt(0).toUpperCase() + object.type.slice(1);
}

/** The kind of object, for the icon beside its name. */
export function objectKind(object: LessonObject): 'text' | 'shape' | 'ink' | 'other' {
  if (isTextObject(object)) return 'text';
  if (isShapeObject(object)) return 'shape';
  if (isInkObject(object)) return 'ink';
  return 'other';
}
