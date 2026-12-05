import type { Page } from '../format';
import { edit, isLocked, limitMove, positionOf } from '../model';
import type { Locks } from '../model';
import type { PageView } from '../view/page-view';
import type { Workspace } from './types';

/**
 * The selected objects, picked up to be moved together: by a drag, or by the
 * arrow keys. Until the move is saved they are only shown moved, and the
 * lesson is not touched. Saving changes the lesson once, as one step that can
 * be undone.
 *
 * Only what can be moved is picked up: text, shapes and permanent ink. One
 * that is locked can still be selected by its row, and stays where it is.
 */
export class Carry {
  readonly #workspace: Workspace;
  readonly #view: PageView;
  /** The page as it was when they were picked up, which the move is worked out from. */
  readonly #page: Page;
  readonly #locks: Locks;
  readonly #moving: Array<{ id: string; element: HTMLElement }> = [];
  readonly #positions: Array<[x: number, y: number]> = [];
  /** How far everything would move if saved now, in points. */
  #by: [dx: number, dy: number] = [0, 0];

  constructor(workspace: Workspace, view: PageView) {
    this.#workspace = workspace;
    this.#view = view;
    this.#page = workspace.page;
    this.#locks = workspace.locks;
    const selected = new Set(workspace.selection);
    for (const object of this.#page.objects) {
      if (!selected.has(object.id) || isLocked(object, this.#locks)) continue;
      const element = view.objects.elementFor(object.id);
      const position = positionOf(object);
      if (!element || !position) continue;
      this.#moving.push({ id: object.id, element });
      this.#positions.push(position);
    }
  }

  /** How far everything is shown moved, in points. */
  get by(): readonly [dx: number, dy: number] {
    return this.#by;
  }

  /**
   * Shows everything moved by an amount from where it was picked up. The move
   * is cut short so that ten points of each object stay on the page, which is
   * where saving it will leave them: the editing function cuts it short the same way.
   */
  showMoved(wanted: readonly [dx: number, dy: number]): void {
    this.#by = limitMove(this.#positions, wanted, this.#page.size);
    // The separate `translate` property, which the page drawer leaves alone.
    for (const { element } of this.#moving) element.style.translate = `${this.#by[0]}px ${this.#by[1]}px`;
    // The handles of the one selected object go with it.
    if (this.#moving.length > 0) this.#view.overlay.showHandlesMoved(this.#by);
  }

  /** Shows everything where the lesson says it is again, and changes nothing. */
  putBack(): void {
    for (const { element } of this.#moving) element.style.translate = '';
    this.#view.overlay.showHandlesMoved([0, 0]);
  }

  /**
   * Moves everything in the lesson as far as it is shown moved, as one step,
   * and shows it there. Nothing is saved if that is no distance at all.
   */
  save(): void {
    this.putBack();
    const [dx, dy] = this.#by;
    const ids = this.#moving.map(({ id }) => id);
    const command = edit.moveObjects(this.#page, ids, dx, dy, this.#view.measureText, this.#locks);
    if (command) this.#workspace.run(command);
  }
}
