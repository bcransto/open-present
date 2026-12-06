import type { Page } from '../format';
import { canBeCopied, edit, footingOf, isLocked, limitMove } from '../model';
import type { Locks, NewCopyId } from '../model';
import type { PageView } from '../view/page-view';
import type { Workspace } from './types';

/** Some of the selected objects, as they are drawn, and the point of each that is kept on the page, where it was when picked up. */
interface Held {
  elements: HTMLElement[];
  footings: Array<[x: number, y: number]>;
}

/**
 * The selected objects, picked up to be moved together: by a drag, or by the
 * arrow keys. Until the move is saved they are only shown moved, and the
 * lesson is not touched. Saving changes the lesson once, as one step that can
 * be undone.
 *
 * Only what can be moved is picked up: text, shapes and permanent ink. One
 * that is locked can still be selected by its row, and stays where it is.
 *
 * A drag can leave copies instead, which is what holding Option does. Then
 * the objects are shown staying where they are, with copies of them shown
 * moved, and saving adds the copies and selects them. What is copied is
 * whatever duplicating the selection would copy, which is the model's to say:
 * a locked object is, though it would not have moved.
 */
export class Carry {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  /** The page as it was when they were picked up, which the move is worked out from. */
  readonly #page: Page;
  readonly #locks: Locks;
  /** The ids of everything selected when they were picked up. The editing functions pass over what they leave. */
  readonly #ids: readonly string[];
  /** What a move moves. */
  readonly #moved: Held = { elements: [], footings: [] };
  /** What a drag that leaves copies makes copies of. */
  readonly #copied: Held = { elements: [], footings: [] };
  /** How far everything would move if saved now, in points. */
  #by: [dx: number, dy: number] = [0, 0];
  /** True if saving now would leave copies that far off, and move nothing. */
  #copying = false;

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
    this.#page = workspace.page;
    this.#locks = workspace.locks;
    this.#ids = [...workspace.selection];
    const selected = new Set(this.#ids);
    for (const object of this.#page.objects) {
      if (!selected.has(object.id)) continue;
      const element = view.objects.elementFor(object.id);
      const footing = footingOf(object, this.#page, view.measureText);
      if (!element || !footing) continue;
      const hold = (held: Held): void => {
        held.elements.push(element);
        held.footings.push(footing);
      };
      if (!isLocked(object, this.#locks)) hold(this.#moved);
      if (canBeCopied(object)) hold(this.#copied);
    }
  }

  /** How far everything is shown moved, in points. */
  get by(): readonly [dx: number, dy: number] {
    return this.#by;
  }

  /**
   * Shows everything moved by an amount from where it was picked up, or with
   * `copying`, shows it where it was and copies of it moved by that amount.
   * The move is cut short so that ten points of each object stay on the page,
   * which is where saving it will leave them: the editing functions cut it
   * short the same way.
   */
  showMoved(wanted: readonly [dx: number, dy: number], copying = false): void {
    const held = copying ? this.#copied : this.#moved;
    this.#copying = copying;
    this.#by = limitMove(held.footings, wanted, this.#page.size);
    // The separate `translate` property, which the page drawer leaves alone.
    const moved = copying ? '' : `${this.#by[0]}px ${this.#by[1]}px`;
    for (const element of this.#moved.elements) element.style.translate = moved;
    // Copies are taken of the objects as they are drawn where the lesson has them.
    this.#view.overlay.showCopies(copying ? this.#copied.elements : null, this.#by);
    // The handles of the one selected object go with it, or with its copy, which will be the one selected.
    this.#view.overlay.showHandlesMoved(held.elements.length > 0 ? this.#by : [0, 0]);
  }

  /** Shows everything where the lesson says it is again, and changes nothing. */
  putBack(): void {
    for (const element of this.#moved.elements) element.style.translate = '';
    this.#view.overlay.showCopies(null);
    this.#view.overlay.showHandlesMoved([0, 0]);
  }

  /**
   * Changes the lesson to what is shown, as one step: moves everything as far
   * as it is shown moved, or adds the copies where they are shown and selects
   * them. Nothing is saved if that is no distance at all.
   */
  save(): void {
    this.putBack();
    const [dx, dy] = this.#by;
    const workspace = this.#workspace;
    const measureText = this.#view.measureText;
    if (!this.#copying) {
      const command = edit.moveObjects(this.#page, this.#ids, dx, dy, measureText, this.#locks);
      if (command) workspace.run(command);
      return;
    }

    const copies: string[] = [];
    // The copies of a group are given a group of their own, whose id is no object to select.
    const newId: NewCopyId = (kind) => {
      const id = workspace.newId(kind);
      if (kind === 'o') copies.push(id);
      return id;
    };
    const command = edit.dragCopies(this.#page, this.#ids, dx, dy, newId, measureText);
    if (command && workspace.run(command)) workspace.select(copies);
  }
}
