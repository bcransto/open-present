import type { LessonObject, Page } from '../format';
import { alignDragged, boundsOfAll, canBeCopied, edit, footingOf, isClassInk, isLocked, limitMove, measure } from '../model';
import type { AlignmentLine, Bounds, Locks, NewCopyId } from '../model';
import type { PageView } from '../view/page-view';
import type { Workspace } from './types';

/** Some of the selected objects, as they are drawn, and the point of each that is kept on the page, where it was when picked up. */
interface Held {
  objects: LessonObject[];
  elements: HTMLElement[];
  footings: Array<[x: number, y: number]>;
}

/** What a drag is lined up by: the rectangle everything dragged covers together, and the rectangle of each thing that stays. */
interface Frames {
  box: Bounds;
  still: Bounds[];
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
 * with the page: where to, and the lines that show it, are the model's to say,
 * in `alignDragged`. What stays is everything on the page that this drag does
 * not move, which for a drag of copies includes the objects copied. The arrow
 * keys do not ask for it: they move by steps of their own.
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
  readonly #moved: Held = { objects: [], elements: [], footings: [] };
  /** What a drag that leaves copies makes copies of. */
  readonly #copied: Held = { objects: [], elements: [], footings: [] };
  /** What each of those two is lined up by, worked out when it is first asked for: `null` if there is nothing to line up. */
  readonly #frames = new Map<Held, Frames | null>();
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
        held.objects.push(object);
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
   * short the same way. With `aligning` it is then pulled into line, if it is
   * near to lining up, and the lines that show it are drawn.
   */
  showMoved(wanted: readonly [dx: number, dy: number], { copying = false, aligning = false }: Showing = {}): void {
    const held = copying ? this.#copied : this.#moved;
    this.#copying = copying;
    const limited = limitMove(held.footings, wanted, this.#page.size);
    const lined = aligning ? this.#linedUp(held, limited) : null;
    this.#by = lined?.by ?? limited;
    this.#view.overlay.showAlignmentLines(lined?.lines ?? []);
    // The separate `translate` property, which the page drawer leaves alone.
    const moved = copying ? '' : `${this.#by[0]}px ${this.#by[1]}px`;
    for (const element of this.#moved.elements) element.style.translate = moved;
    // Copies are taken of the objects as they are drawn where the lesson has them.
    this.#view.overlay.showCopies(copying ? this.#copied.elements : null, this.#by);
    // The handles of the one selected object go with it, or with its copy, which will be the one selected.
    this.#view.overlay.showHandlesMoved(held.elements.length > 0 ? this.#by : [0, 0]);
  }

  /**
   * A move pulled into line with what stays where it is, and the lines that show it. `null` if
   * there is nothing to line up, or if the pull would take an object further off the page than a
   * drag may: the move is then left as it was.
   */
  #linedUp(held: Held, limited: [dx: number, dy: number]): { by: [dx: number, dy: number]; lines: AlignmentLine[] } | null {
    const frames = this.#framesFor(held);
    if (!frames) return null;
    const lined = alignDragged(frames.box, frames.still, this.#page.size, limited, this.#view.scale);
    const kept = limitMove(held.footings, lined.by, this.#page.size);
    return kept[0] === lined.by[0] && kept[1] === lined.by[1] ? lined : null;
  }

  /** What a drag of these objects is lined up by. Text is measured for it, so it is worked out once, and only if asked for. */
  #framesFor(held: Held): Frames | null {
    const known = this.#frames.get(held);
    if (known !== undefined) return known;
    const measureText = this.#view.measureText;
    // What this drag moves. A drag of copies moves none of the objects on the page.
    const moving = new Set(held === this.#moved ? held.objects : []);
    const dragged = measure(held.objects, this.#page, measureText);
    // Class ink is no object to line up with: it is drawn all together, and is never picked up.
    const staying = this.#page.objects.filter((object) => !moving.has(object) && !isClassInk(object));
    const frames = dragged.length === 0 ? null : { box: boundsOfAll(dragged), still: measure(staying, this.#page, measureText).map((each) => each.bounds) };
    this.#frames.set(held, frames);
    return frames;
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
