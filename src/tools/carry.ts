import type { LessonObject, Page } from '../format';
import { alignDragged, boundsOfAll, canBeCopied, edit, isLocked, limitMove, linedUpWith, measure, positionOf } from '../model';
import type { Dragged, Locks, Measured, NewCopyId } from '../model';
import type { PageView } from '../view/page-view';
import type { Workspace } from './types';

/** Some of the selected objects, as they are drawn. */
interface Held {
  objects: LessonObject[];
  elements: HTMLElement[];
}

/** How a move is to be shown. */
interface Showing {
  /** True to show the objects where they were and copies of them moved, as a drag with Option held does. */
  copying?: boolean;
  /** True to pull the move into line with what stays where it is, and show what it is lined up with. */
  aligning?: boolean;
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
 *
 * A drag can also be pulled into line with whatever stays where it is, and
 * with the page: where to, what with, and the lines that show it, are the
 * model's to say, in `alignDragged` and `linedUpWith`. This only tells it what
 * the drag moves, which for a drag of copies is nothing on the page: the
 * objects copied stay. The arrow keys do not ask for it: they move by steps
 * of their own.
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
  readonly #moved: Held = { objects: [], elements: [] };
  /** What a drag that leaves copies makes copies of. */
  readonly #copied: Held = { objects: [], elements: [] };
  /**
   * The rectangle each of those covers, where it was when picked up: what a move is kept within reach of the page by.
   * Text is measured for it, so it is worked out once, and only when something is first moved: a click moves nothing.
   */
  readonly #covered = new Map<Held, Measured[]>();
  /** What the model is told of a drag of each of those two, to line it up, worked out when it is first asked for. */
  readonly #dragged = new Map<Held, Dragged | null>();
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
      // A kind from a newer build has no place this one knows how to change.
      if (!element || !positionOf(object)) continue;
      const hold = (held: Held): void => {
        held.objects.push(object);
        held.elements.push(element);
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
   * The move is cut short so that none of them goes out of reach of the page,
   * which is where saving it will leave them: the editing functions cut it
   * short the same way, by the model's `limitMove`. With `aligning` it is
   * also pulled into line, if it is near to lining up, and the lines that
   * show it are drawn.
   */
  showMoved(wanted: readonly [dx: number, dy: number], { copying = false, aligning = false }: Showing = {}): void {
    const held = copying ? this.#copied : this.#moved;
    this.#copying = copying;
    const dragged = aligning ? this.#draggedFor(held) : null;
    const lined = dragged ? alignDragged(dragged, this.#page.size, wanted, this.#view.scale) : null;
    this.#by =
      lined?.by ??
      limitMove(
        this.#coveredBy(held).map(({ bounds }) => bounds),
        wanted,
        this.#page.size,
      );
    this.#view.overlay.showAlignmentLines(lined?.lines ?? []);
    // The separate `translate` property, which the page drawer leaves alone.
    const moved = copying ? '' : `${this.#by[0]}px ${this.#by[1]}px`;
    for (const element of this.#moved.elements) element.style.translate = moved;
    // Copies are taken of the objects as they are drawn where the lesson has them.
    this.#view.overlay.showCopies(copying ? this.#copied.elements : null, this.#by);
    // The handles of the one selected object go with it, or with its copy, which will be the one selected.
    this.#view.overlay.showHandlesMoved(held.elements.length > 0 ? this.#by : [0, 0]);
  }

  #coveredBy(held: Held): Measured[] {
    let covered = this.#covered.get(held);
    if (!covered) this.#covered.set(held, (covered = measure(held.objects, this.#page, this.#view.measureText)));
    return covered;
  }

  /** What the model is told of a drag of these objects, to line it up: `null` if there is nothing to line up. Worked out once, and only if asked for. */
  #draggedFor(held: Held): Dragged | null {
    const known = this.#dragged.get(held);
    if (known !== undefined) return known;
    const covered = this.#coveredBy(held);
    const leavesCopies = held === this.#copied;
    const dragged =
      covered.length === 0
        ? null
        : {
            box: boundsOfAll(covered),
            covers: covered.map(({ bounds }) => bounds),
            still: linedUpWith(this.#page, leavesCopies ? [] : held.objects, this.#view.measureText),
            leavesCopies,
          };
    this.#dragged.set(held, dragged);
    return dragged;
  }

  /** Shows everything where the lesson says it is again, and changes nothing. */
  putBack(): void {
    this.#view.overlay.showAlignmentLines([]);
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
