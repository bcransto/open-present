import { flushSync } from 'svelte';
import { clipAssets, isShapeObject, isTextObject, parseClip, serializeClip, writeLessonFile } from '../format';
import type {
  AssetMap,
  Clip,
  LayerName,
  Lesson,
  LessonFile,
  LessonObject,
  Page,
  ShapeObject,
  TextObject,
} from '../format';
import {
  COVERS_ALL,
  CommandError,
  DEFAULT_INK_STYLES,
  DEFAULT_PAINT,
  HAND,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_SIDES,
  DEFAULT_TEXT_STYLE,
  LessonDocument,
  afterTap,
  blankLesson,
  canBeCopied,
  clipOfItem,
  coveredBy,
  edit,
  findObject,
  groupedWith,
  hasAction,
  hiddenOn,
  inkStyleOf,
  isSideCount,
  libraryItemOf,
  pageInViewAfter,
  paintOf,
  rowRange,
  selectableOn,
  textStyleOf,
  toBeCentred,
  toBeGrouped,
  wholeGroups,
} from '../model';
import type {
  Alignment,
  Axis,
  Command,
  DocumentOptions,
  FrameField,
  IdPrefix,
  Locks,
  NewCopyId,
  Orientation,
  Paint,
  PenHolder,
  InkStyles,
  InkTool,
  PenStyle,
  ShapeToDraw,
  Shown,
  StackShift,
  StoredPicture,
  TextMeasurer,
  TextStyle,
} from '../model';
import { titleFromFileName } from '../model';
import { TOOLS_IN } from '../tools/types';
import { FITTED, limitZoom, zoomStepped } from '../view/zoom';
import { ERASER_SIZE, NEW_TEXT_BOX_WIDTH } from '../settings/core';
import type { Elsewhere, KeepNew, KeptElsewhere } from './elsewhere';
import type { Pressed, ToSave, Written } from './written';
import type { Settings } from './settings.svelte';
import type { CroppingHandle, EditingHandle, Mode, ToolId, Workspace } from '../tools/types';

/** What a session has to be given, because it cannot work it out from the lesson. */
export interface SessionOptions {
  /** How big a text box is when drawn. Whatever draws the page supplies it. */
  measureText: TextMeasurer;
  /** Whether the revealer starts on, as it was left on this Mac. Left out, it starts off. */
  revealer?: boolean;
  /** The colour and width each holder of a pen draws with, and highlights with, as they were left on this Mac. Left out, all start the same. */
  inkStyles?: InkStyles;
  /** This Mac's settings. */
  settings: Settings;
}

/** The saves to one place: the one under way, or the last there was, and the one that waits for it, if any, with the lesson it is a save of. */
interface Turns {
  underWay: Promise<void>;
  waiting: { save: Promise<void>; lesson: object } | null;
}

/**
 * What the window is showing: the open lesson, the page in view, the active
 * tool and what is selected. This is the bridge between the plain-data model
 * and Svelte: anything read through it updates when the lesson changes.
 *
 * None of it is saved with the lesson.
 */
export class Session implements Workspace {
  #doc = $state.raw(new LessonDocument(blankLesson()));
  /** Goes up on every change to the lesson, which is plain data Svelte cannot watch. */
  #revision = $state(0);
  /** The page in view, by its id: it stays in view wherever it is moved to among the pages. */
  #pageId = $state('p1');
  /** The ids of the lesson's pages, in order, when last looked at. What a change did to them says which page to show. */
  #pageIds: readonly string[] = ['p1'];
  #notice = $state<string | null>(null);
  /** The place the notice says a save to went wrong in, or is on its way to, if it says so of one: see `showNotice`. */
  #noticeOfSaveTo: object | null = null;
  /** The file on disk the lesson is saved as, once it has been saved or opened. */
  #file = $state.raw<FileSystemFileHandle | null>(null);
  /** Where the lesson is kept instead of in a file, if an add-on opened it from a place of its own. */
  #elsewhere = $state.raw<Elsewhere | null>(null);
  /** What is done each time a save of the lesson is recorded: see `whenSaved`. */
  #whenSaved: (() => void) | null = null;
  /** Whether the lesson in the window is one that another window left, taken up as this window opened: see `leftByAnotherWindow`. */
  #leftByAnotherWindow = false;
  /** How many times a save has been pressed for in this window. Each press takes the next number as it is made, so a later press has a later one: `pressSave`. */
  #saves = 0;
  /** The number of the press whose save last put the lesson where it is kept, or one more than the last press before it was put there some other way: see `#isLatestChoice`. */
  #keptSince = 0;
  /** The saves under way and waiting, by the place each saves to: see `saveInTurn`. */
  readonly #turns = new WeakMap<object, Turns>();
  /**
   * What a lesson that no add-on keeps now says of where it is kept: see `keptElsewhere`. Given as something
   * to ask, since a place an add-on has let go of can still learn more of where the lesson is, as when a save
   * that was under way then comes to its end.
   */
  #saidKeptElsewhere: (() => KeptElsewhere) | null = null;
  /** An add-on's way of keeping a lesson that is kept nowhere yet, if one has offered it. */
  #keepNew: KeepNew | null = null;
  #stopListening: () => void;

  #mode = $state<Mode>('prep');
  #zoom = $state(FITTED);
  /**
   * What taps have shown and hidden while teaching. It lasts for the teaching
   * session and is never saved: the lesson keeps only how each object starts.
   */
  #shown = $state.raw<Shown>(new Map());
  /** An object to point out on the page, such as a tap target hovered in the controls. */
  #highlightId = $state<string | null>(null);
  /**
   * True while the revealer is on: while teaching, a cover lies over the
   * page. It is one thing for the whole window, whatever page or lesson is
   * in view, and stays as it is through preparing, where it shows nothing.
   * The window does not keep it from one opening to the next: whoever makes
   * the session says how it starts, and reads `revealer` to remember it.
   */
  #revealer = $state(false);
  /**
   * Where the edge of the revealer's cover is on the page in view, in points
   * down from its top. It is kept nowhere else, and for no other page: the
   * cover goes back over the whole page whenever the page is turned, the
   * revealer is turned on, or teaching begins.
   */
  #coverEdge = $state(COVERS_ALL);
  /**
   * True while locks are ignored in Prep, so that locked objects can be
   * picked up and nudged. The lesson keeps which objects are locked.
   */
  #ignoringLocks = $state(false);
  #tool = $state<ToolId>('select');
  /** The tool that draws ink that was last in hand: the pen, until the highlighter has been. */
  #inkTool: InkTool = 'pen';
  /**
   * The colour and width each holder draws with, with the pen and with the highlighter. The window does not keep
   * them from one opening to the next: whoever makes the session says how
   * they start, and reads `inkStyles` to remember them.
   */
  #inkStyles = $state.raw<InkStyles>(DEFAULT_INK_STYLES);
  /** Who pressed last: the hand on the mouse, or a holder that an add-on has named. */
  #penHolder = $state<PenHolder>(HAND);
  #selection = $state.raw<readonly string[]>([]);
  /**
   * The row the selection was last chosen by, in the Layers panel, with the selection that left.
   * It holds only for that very selection: anything else that selects puts a new list in its place,
   * and the row is then no longer what chose it. Shift and a click on a row asks for it.
   */
  #chosenBy: { row: string; selection: readonly string[] } | null = null;
  #editing = $state.raw<{ handle: EditingHandle; objectId: string | null } | null>(null);
  /** The picture being cropped, if one is. It and a text box being typed in are never both open. */
  #cropping = $state.raw<{ handle: CroppingHandle; objectId: string } | null>(null);
  /** The formatting of the box being typed in, which is not in the lesson yet. */
  #draftStyle = $state.raw<TextStyle | null>(null);
  /** The formatting the next new text box starts with. */
  #textDefaults = $state.raw<TextStyle>({ ...DEFAULT_TEXT_STYLE });
  /** The fill and outline of the next shape or polygon drawn. */
  #paintDefaults = $state.raw<Paint>({ ...DEFAULT_PAINT });
  /** What the Shape tool draws next. */
  #shapeToDraw = $state<ShapeToDraw>(DEFAULT_SHAPE_STYLE.shape);
  /** How many sides the next polygon drawn by a drag has. */
  #polygonSides = $state(DEFAULT_SIDES);
  readonly #measureText: TextMeasurer;
  readonly #settings: Settings;

  constructor(options: SessionOptions) {
    this.#measureText = options.measureText;
    this.#settings = options.settings;
    this.#revealer = options.revealer ?? false;
    this.#inkStyles = options.inkStyles ?? DEFAULT_INK_STYLES;
    this.#stopListening = this.#listen();
  }

  // ---- The lesson ----

  /**
   * Replaces the lesson in the window with another.
   *
   * @param source where it came from: the file it is saved as, if any, or the place an add-on keeps it, or for
   *   a lesson brought back from the browser's storage what it says of where it is kept; and the page to start
   *   on, which is the first unless a session is being restored
   */
  open(
    file: LessonFile,
    source: DocumentOptions & {
      handle?: FileSystemFileHandle | null;
      elsewhere?: Elsewhere | null;
      keptElsewhere?: KeptElsewhere | null;
      leftByAnotherWindow?: boolean;
      pageIndex?: number;
      mode?: Mode;
    } = {},
  ): void {
    this.finishEditing();
    if (source.mode) this.setMode(source.mode);
    this.#stopListening();
    this.#doc = new LessonDocument(file, source);
    this.#shown = new Map();
    this.#highlightId = null;
    this.#ignoringLocks = false;
    this.#file = source.handle ?? null;
    this.#elsewhere = source.handle ? null : (source.elsewhere ?? null);
    this.#leftByAnotherWindow = source.leftByAnotherWindow === true;
    const said = source.handle || this.#elsewhere ? null : (source.keptElsewhere ?? null);
    this.#saidKeptElsewhere = said && (() => said);
    this.#pageIds = file.lesson.pages.map((page) => page.id);
    this.#pageId = this.#pageIds[Math.min(Math.max(0, source.pageIndex ?? 0), this.#pageIds.length - 1)]!;
    this.#selection = [];
    this.#coverEdge = COVERS_ALL;
    this.#tell(null);
    // Every lesson opens with its page fitted. The zoom is no part of a lesson, and is kept nowhere.
    this.#zoom = FITTED;
    this.#revision++;
    this.#stopListening = this.#listen();
  }

  /** The file the lesson is saved as, or `null` if it has never been saved. */
  get file(): FileSystemFileHandle | null {
    return this.#file;
  }

  /** Where the lesson is kept instead of in a file on this Mac, or `null` if it is kept in a file or nowhere yet. */
  get elsewhere(): Elsewhere | null {
    return this.#elsewhere;
  }

  /**
   * True if the lesson in the window is one that another window, now gone, left behind with its changes, and
   * that this window took up as it opened. It was not the teacher's own doing in this window, so whatever
   * takes the lesson up may want to say what it is.
   */
  get leftByAnotherWindow(): boolean {
    return this.#leftByAnotherWindow;
  }

  /**
   * What the lesson in the window says of where it is kept, when that is a place of an add-on's: the place it
   * is kept in now, or for a lesson that no add-on has taken up, what was stored with it. It is what is stored
   * with the lesson. An add-on that finds its own name on it may take the lesson up, with `keepElsewhere`: it
   * is the one thing that says a lesson in the window is the lesson kept there. `null` for a lesson kept in a
   * file on this Mac, or nowhere.
   */
  get keptElsewhere(): KeptElsewhere | null {
    return this.#elsewhere?.kept ?? this.#saidKeptElsewhere?.() ?? null;
  }

  /**
   * Says where the lesson in the window is kept, without opening it again: for an add-on
   * that finds the lesson it keeps already back in the window, changes and all.
   */
  keepElsewhere(elsewhere: Elsewhere): void {
    this.#file = null;
    this.#elsewhere = elsewhere;
    this.#keptSince = this.#saves + 1;
  }

  /**
   * For an add-on that is stopping: it keeps the lesson no longer. The lesson still says where it was kept, so
   * that the add-on can take it up when it is on again, and until then it is saved as a lesson kept nowhere is.
   * Nothing happens if the lesson is not kept there.
   */
  leaveElsewhere(elsewhere: Elsewhere): void {
    if (this.#elsewhere !== elsewhere) return;
    this.#saidKeptElsewhere = () => elsewhere.kept;
    this.#elsewhere = null;
    this.#keptSince = this.#saves + 1;
  }

  /** What Save does with a lesson that is kept nowhere yet, in place of asking for a file on this Mac, or `null`. */
  get keepNew(): KeepNew | null {
    return this.#keepNew;
  }

  /** Has Save give a lesson that is kept nowhere yet to an add-on, or with `null` ask for a file on this Mac again. */
  offerToKeepNew(keep: KeepNew | null): void {
    this.#keepNew = keep;
  }

  /** The lesson's name: its file's name without the extension, or its title if it has no file yet. */
  get name(): string {
    const fileName = this.#file?.name ?? this.#elsewhere?.name;
    return fileName === undefined ? this.lesson.title : titleFromFileName(fileName);
  }

  /** True when the lesson has changes that are not in its file, or has no file. */
  get isDirty(): boolean {
    void this.#revision;
    return this.#doc.isDirty;
  }

  /** True for a lesson saved by a newer version of the app. It can be shown but not changed or saved. */
  get readOnly(): boolean {
    return this.#doc.readOnly;
  }

  /** True for a lesson that cannot be changed, which the teacher is then told: one saved by a newer version of the app. */
  refusesChange(): boolean {
    if (!this.#doc.readOnly) return false;
    this.#tell('This lesson was saved by a newer version of OpenPresent. It is open read-only.');
    return true;
  }

  /** True for a lesson this version cannot save, which the teacher is then told. Asked before the teacher is asked where to save it. */
  refusesSaving(): boolean {
    if (!this.#doc.readOnly) return false;
    this.#tell('This lesson was saved by a newer version of OpenPresent, and this version cannot save it.');
    return true;
  }

  /**
   * Save was pressed, or something else that saves was asked for. What comes back fixes what that save is of:
   * the lesson that is in the window now, kept where it is kept now. A save is made of that lesson and of no
   * other, however long it waits and whatever is in the window by then. It also fixes the save's place among
   * the teacher's choices of where to keep the lesson: see `#isLatestChoice`.
   *
   * Words still being typed in a text box are taken into the lesson here, and the box is closed, as a
   * picture being cropped is kept as it is: at the press, which is a time the teacher chose, and at no
   * later time. A save that waits its turn does not close a box the teacher has begun since. It would close
   * mid-word, and the letters typed next would go to the page as shortcuts.
   */
  pressSave(): Pressed {
    this.finishEditing();
    this.#saves += 1;
    return { lesson: this.#doc, kept: this.#file ?? this.#elsewhere, order: this.#saves };
  }

  /** True while the lesson a press of Save was for is still the one in the window. */
  holds(pressed: Pressed): boolean {
    return pressed.lesson === this.#doc;
  }

  /**
   * The lesson, ready to be saved under a file name: what is written has the title the name of its file gives
   * it. Every save is of this, wherever it goes: a file on this Mac, or a place an add-on keeps it.
   *
   * It is the lesson as it is now, so that what was changed while the save waited goes in. Words in a text box
   * that is still being typed in are not in the lesson yet, and are not in this save: they are still to be
   * saved once the box is closed (`pressSave` says why the box is not closed here). But it is only ever
   * the lesson that Save was pressed for. If another lesson is in the window by now, there is nothing to save,
   * and nothing is said: the teacher has moved on from that lesson.
   *
   * Nothing of the lesson in the window is changed here. A save can be refused or fail, and the lesson is then
   * as it was, name and all. It can also take a while, and the lesson be changed, or another be in the window,
   * by the time it is done. So what comes back says which lesson was written and how it stood, and whatever
   * records the save hands that back: `markSaved`, `markSavedElsewhere` and `keepSavedElsewhere`.
   *
   * @param pressed the press this save is for: `pressSave`
   * @returns the lesson as it is written to a file, with what that is a writing of. `null` if the window no
   *   longer holds the lesson that was pressed for, and for a lesson this version cannot save, which the teacher is then told
   */
  toSaveAs(fileName: string, pressed: Pressed): ToSave | null {
    if (!this.holds(pressed)) return null;
    if (this.refusesSaving()) return null;
    const bytes = writeLessonFile({ lesson: { ...this.lesson, title: titleFromFileName(fileName) }, assets: this.assets });
    return { bytes, written: { lesson: this.#doc, at: this.#doc.savePoint, order: pressed.order } };
  }

  /**
   * Makes a save of the lesson to a place in its turn, so that two saves to one place never overlap. A save
   * asked for while another to that place is under way is made after it. Asked for again before its turn has
   * come, it is that same save: one save follows, not one for each time it was asked.
   *
   * A save that has waited is still the save that was pressed for. When its turn comes it is made only if the
   * window still holds that lesson, and, for a save to where the lesson was kept, only if the lesson is still
   * kept there. Otherwise it is dropped, and nothing is said: the teacher has since put another lesson in the
   * window, or chosen another place for this one.
   *
   * Two saves under way at once to one file would each ask what the file is before the other had changed it,
   * and the slower would leave the file holding the older lesson. Saves to different places do not wait for
   * each other, so that a lesson can still be saved on this Mac while a save somewhere slow is stuck.
   *
   * @param place where the lesson is saved: the file, or the place an add-on keeps it in
   * @param pressed the press this save is for: `pressSave`
   * @param save makes the save: it readies the lesson with `toSaveAs` when its turn comes, and records it when it is done
   */
  saveInTurn(place: object, pressed: Pressed, save: () => Promise<void>): Promise<void> {
    // A press for a lesson that has left the window is dropped here, before it has any part in the turns of the place:
    // it may come late, to a place that is by now another lesson's, and must change nothing of that lesson's saves.
    if (!this.holds(pressed)) return Promise.resolve();
    const turns = this.#turns.get(place) ?? { underWay: Promise.resolve(), waiting: null };
    this.#turns.set(place, turns);
    if (turns.waiting?.lesson === pressed.lesson) return turns.waiting.save;
    const begin = (): Promise<void> => {
      if (turns.waiting?.save === waiting) turns.waiting = null;
      const moved = pressed.kept === place && (this.#file ?? this.#elsewhere) !== place;
      // A save that is dropped is no save under way: what is under way stays as it is, for the next to wait for.
      if (!this.holds(pressed) || moved) return Promise.resolve();
      turns.underWay = save();
      return turns.underWay;
    };
    // After the save that waits, if there is one, and else the save under way, whether it worked or not.
    const waiting = (turns.waiting?.save ?? turns.underWay).then(begin, begin);
    turns.waiting = { save: waiting, lesson: pressed.lesson };
    return waiting;
  }

  /**
   * Records that a lesson has just been written to this file, which is where it is kept from now on.
   *
   * @returns false, with nothing done, if another lesson is in the window by now, or, for a file the lesson was not kept in, if the teacher has since chosen another place for the lesson: the file is not this one's
   */
  markSaved(handle: FileSystemFileHandle, written: Written): boolean {
    if (written.lesson !== this.#doc) return false;
    if (this.#file !== handle) {
      if (!this.#isLatestChoice(written)) return false;
      this.#file = handle;
      this.#elsewhere = null;
      this.#saidKeptElsewhere = null;
    }
    this.#savedAs(handle, handle.name, written);
    return true;
  }

  /**
   * Records that a lesson has just been saved in the place an add-on keeps it.
   *
   * @returns false, with nothing done, if the lesson in the window is another by now, or is no longer kept there
   */
  markSavedElsewhere(written: Written, elsewhere: Elsewhere): boolean {
    if (written.lesson !== this.#doc) return false;
    if (this.#elsewhere !== elsewhere) {
      // The lesson is not marked as saved. But if the add-on let go of it while this save was under way, what the
      // lesson says of where it is kept has changed with the save, and what is stored of the lesson must say so too.
      this.#whenSaved?.();
      return false;
    }
    this.#savedAs(elsewhere, elsewhere.name, written);
    return true;
  }

  /**
   * Records that a lesson has just been saved in a place of an add-on's where it was not kept before, which is
   * where it is kept from now on.
   *
   * @returns false, with nothing done, if another lesson is in the window by now, or the teacher has since chosen another place for this one: the place is not this lesson's
   */
  keepSavedElsewhere(written: Written, elsewhere: Elsewhere): boolean {
    if (written.lesson !== this.#doc || !this.#isLatestChoice(written)) return false;
    this.#file = null;
    this.#elsewhere = elsewhere;
    this.#savedAs(elsewhere, elsewhere.name, written);
    return true;
  }

  /**
   * True if a save that would move the lesson to a new place may still do so, and notes that it has. Where a
   * lesson is kept is the teacher's latest choice. A save that was begun before another, and finishes after
   * that one has put the lesson somewhere, does not take the lesson back: what it wrote is in its place, and
   * the lesson stays where the later choice put it. So does one begun before the lesson was put somewhere by
   * other means than a save, as when an add-on takes it up or lets it go.
   */
  #isLatestChoice(written: Written): boolean {
    if (written.order < this.#keptSince) return false;
    this.#keptSince = written.order;
    return true;
  }

  /**
   * The lesson in the window was saved in this place, under this file name, as it stood when it was written.
   * Its title follows the name, as the title in what was written does: see `toSaveAs`. Changed since, it is
   * still not saved.
   */
  #savedAs(place: object, fileName: string, written: Written): void {
    this.#doc.retitle(titleFromFileName(fileName));
    this.#doc.markSaved(written.at);
    // What was said of an earlier save to this place is no longer so. What was said of a save to another place still is.
    if (this.#noticeOfSaveTo === place) this.#tell(null);
    this.#whenSaved?.();
  }

  /**
   * Has something done each time a save of the lesson is recorded, as part of recording it. The app stores the
   * lesson in the browser then, at once: what was stored before says the lesson has changes, and may say an
   * older file or an older version of it, and a window reloaded a moment after a save must not find that.
   */
  whenSaved(listener: () => void): void {
    this.#whenSaved = listener;
  }

  /** Read this in an effect to run it again whenever the lesson changes. */
  get revision(): number {
    return this.#revision;
  }

  get lesson(): Lesson {
    void this.#revision;
    return this.#doc.lesson;
  }

  /** The lesson's assets: the PDFs behind its pages, and the files of its pictures. */
  get assets(): AssetMap {
    return this.#doc.assets;
  }

  /**
   * Runs a command on the lesson, as one step that can be undone.
   *
   * @returns true if the lesson took the change. If it did not, it is as it was, and a notice says why.
   */
  run(command: Command): boolean {
    if (this.refusesChange()) return false;
    try {
      this.#doc.execute(command);
      return true;
    } catch (error) {
      // The lesson refused the change and is as it was, for example a page
      // typed a size no page can be. Say why, and carry on.
      if (!(error instanceof CommandError)) throw error;
      this.#tell(error.message);
      return false;
    }
  }

  newId(prefix: IdPrefix): string {
    return this.#doc.newId(prefix);
  }

  get canUndo(): boolean {
    void this.#revision;
    return this.#doc.canUndo;
  }

  get canRedo(): boolean {
    void this.#revision;
    return this.#doc.canRedo;
  }

  /** What undo would reverse, such as "Move", for the button's tooltip. */
  get undoLabel(): string | null {
    void this.#revision;
    return this.#doc.undoLabel;
  }

  get redoLabel(): string | null {
    void this.#revision;
    return this.#doc.redoLabel;
  }

  undo(): void {
    this.finishEditing();
    this.#doc.undo();
  }

  redo(): void {
    this.finishEditing();
    this.#doc.redo();
  }

  // ---- Pages ----

  get pageCount(): number {
    return this.lesson.pages.length;
  }

  /** The page in view, counting from 0. */
  get pageIndex(): number {
    return Math.max(
      0,
      this.lesson.pages.findIndex((page) => page.id === this.#pageId),
    );
  }

  /** The page in view. */
  get page(): Page {
    const page = this.lesson.pages[this.pageIndex];
    if (!page) throw new Error(`There is no page at position ${this.pageIndex}.`);
    return page;
  }

  get hasPrevious(): boolean {
    return this.pageIndex > 0;
  }

  get hasNext(): boolean {
    return this.pageIndex < this.pageCount - 1;
  }

  previous(): void {
    if (this.hasPrevious) this.#turnTo(this.pageIndex - 1);
  }

  next(): void {
    if (this.hasNext) this.#turnTo(this.pageIndex + 1);
  }

  /** Adds an empty Letter page after the one in view. A page that has just appeared is the one shown. */
  addBlankPage(orientation: Orientation): void {
    this.finishEditing();
    this.run(edit.addBlankPage(this.#doc.newId('p'), orientation, this.pageIndex + 1));
  }

  /** True when the page in view can be deleted: a lesson keeps at least one page. */
  get canDeletePage(): boolean {
    return this.pageCount > 1;
  }

  /** Deletes the page in view. The page that took its place is then shown. */
  deletePage(): void {
    this.finishEditing();
    this.run(edit.deletePage(this.page));
  }

  /** Adds a copy of the page in view straight after it, and shows the copy. */
  duplicatePage(): void {
    this.finishEditing();
    this.run(edit.duplicatePage(this.lesson, this.page, (prefix) => this.#doc.newId(prefix)));
  }

  /** Moves the page in view one place earlier or later among the pages. It stays in view. */
  movePage(by: -1 | 1): void {
    const index = this.pageIndex + by;
    if (index < 0 || index >= this.pageCount) return;
    this.finishEditing();
    this.#do(edit.movePage(this.lesson, this.page, index));
  }

  /** True when the page in view can be given a size. A page from a PDF keeps the size of the PDF page. */
  get canResizePage(): boolean {
    return this.page.background === null;
  }

  /** Gives the page in view a size, in points. */
  setPageSize(size: readonly [width: number, height: number]): void {
    this.finishEditing();
    this.#do(edit.setPageSize(this.page, size, this.#measureText));
  }

  #turnTo(index: number): void {
    this.finishEditing();
    this.#selection = [];
    this.#coverEdge = COVERS_ALL;
    this.#pageId = this.lesson.pages[index]!.id;
  }

  // ---- Preparing and teaching ----

  get mode(): Mode {
    return this.#mode;
  }

  /**
   * Switches between preparing a lesson and teaching it. Going to teach
   * finishes any typing, lets go of the selection, holds locks again, and
   * leaves a tool that works while teaching.
   */
  setMode(mode: Mode): void {
    if (mode === this.#mode) return;
    this.finishEditing();
    this.#selection = [];
    this.#highlightId = null;
    this.#ignoringLocks = false;
    // Each time teaching starts, everything is as the lesson says it starts.
    this.#shown = new Map();
    // And the revealer, if it is on, covers the whole page.
    this.#coverEdge = COVERS_ALL;
    this.#mode = mode;
    if (!TOOLS_IN[mode].includes(this.#tool)) this.#tool = 'select';
  }

  // ---- Zoom ----

  /**
   * How many times its fitted size the page is drawn while the lesson is
   * prepared: 1 is fitted. Turning the page keeps it. While teaching the page
   * is always fitted, and this is what it goes back to afterwards.
   */
  get zoom(): number {
    return this.#zoom;
  }

  /** Zooms the page, while preparing, to as near a size as is offered. */
  setZoom(zoom: number): void {
    if (this.#mode === 'prep') this.#zoom = limitZoom(zoom);
  }

  /**
   * Zooms the page to the next size the buttons offer.
   *
   * @param way 1 for bigger, -1 for smaller
   */
  zoomBy(way: 1 | -1): void {
    this.setZoom(zoomStepped(this.#zoom, way));
  }

  // ---- The revealer ----

  /** True while the revealer is on. It covers the page only while teaching. */
  get revealer(): boolean {
    return this.#revealer;
  }

  /**
   * Turns the revealer on, or off. It is turned on and off while teaching,
   * and not while preparing. Turned on, it covers the whole page.
   */
  toggleRevealer(): void {
    if (this.#mode !== 'teach') return;
    this.#revealer = !this.#revealer;
    this.#coverEdge = COVERS_ALL;
  }

  /**
   * Where the cover's edge is on the page in view, in points down from its
   * top, or `null` when there is no cover: while preparing, or with the
   * revealer off. Everything below the edge is covered.
   */
  get cover(): number | null {
    return this.#mode === 'teach' && this.#revealer ? this.#coverEdge : null;
  }

  /** Leaves the cover's edge at a place on the page in view, when a drag of it ends. How far it can go is the model's to say: see `coverPulled`. */
  pullCover(to: number): void {
    if (this.cover !== null) this.#coverEdge = to;
  }

  // ---- Tap actions ----

  /**
   * Ids of the objects on the page in view that are not showing right now.
   * Only while teaching: while preparing, everything shows, hidden objects faintly.
   */
  get hiddenNow(): ReadonlySet<string> {
    void this.#revision;
    return this.#mode === 'teach' ? hiddenOn(this.page, this.#shown) : new Set();
  }

  canTap(objectId: string): boolean {
    const object = findObject(this.page, objectId);
    return this.#mode === 'teach' && object !== undefined && hasAction(object);
  }

  tap(objectId: string): void {
    const object = findObject(this.page, objectId);
    if (this.#mode === 'teach' && object) this.#shown = afterTap(this.#shown, this.lesson, object);
  }

  /** Adds an object to the ones the selected object shows or hides when tapped, or takes it out. */
  setTapTarget(targetId: string, included: boolean): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.setTapTarget(this.page, object, targetId, included));
  }

  get highlightId(): string | null {
    return this.#highlightId;
  }

  /** Points an object out on the page, or stops when given `null`. */
  highlight(id: string | null): void {
    this.#highlightId = id;
  }

  /**
   * The colour and width the pen draws with, or the highlighter, in both
   * modes. They are those of whoever pressed last, so each holder draws in
   * its own, and the presets show and change the ones of whoever taps them.
   * The highlighter's are apart from the pen's. A holder that has never
   * chosen draws with what the tool starts with in every lesson.
   */
  inkStyle(tool: InkTool): PenStyle {
    return inkStyleOf(this.#inkStyles, tool, this.#penHolder);
  }

  /** Changes the colour or width that whoever pressed last draws with, with one tool, and of no one else and no other tool. */
  setInkStyle(tool: InkTool, change: Partial<PenStyle>): void {
    this.#inkStyles = { ...this.#inkStyles, [tool]: { ...this.#inkStyles[tool], [this.#penHolder]: { ...this.inkStyle(tool), ...change } } };
  }

  /** What every holder draws with, with each tool, to be remembered. */
  get inkStyles(): InkStyles {
    return this.#inkStyles;
  }

  get penHolder(): PenHolder {
    return this.#penHolder;
  }

  /** Says who is pressing, just before the press. */
  setPenHolder(holder: PenHolder): void {
    this.#penHolder = holder;
  }

  /** How much of its page's width a text box made by a click is given, as this Mac's settings say. */
  get newTextBoxShare(): number {
    return this.#settings.value(NEW_TEXT_BOX_WIDTH);
  }

  /** How far the eraser reaches from its middle, in points on the page, in both modes: one of its sizes, and the same whoever holds it. */
  get eraser(): number {
    return this.#settings.value(ERASER_SIZE);
  }

  /** Gives the eraser a size, which is this Mac's setting. One it does not have, among the model's sizes, is not taken. */
  setEraser(size: number): void {
    this.#settings.set(ERASER_SIZE, size);
  }

  // ---- Tools and selection ----

  get tool(): ToolId {
    return this.#tool;
  }

  setTool(tool: ToolId): void {
    // Text is for building a lesson. While teaching, its key does nothing.
    if (!TOOLS_IN[this.#mode].includes(tool)) return;
    this.finishEditing();
    // The Text and Shape tools make new objects, and their controls set what
    // the next one gets. Nothing stays selected, or those controls would
    // restyle an object made earlier instead.
    if (tool !== 'select') this.#selection = [];
    this.#tool = tool;
    if (tool === 'pen' || tool === 'highlighter') this.#inkTool = tool;
  }

  /** The tool that draws ink that is in hand, or was last: what to go back to drawing with. */
  get inkTool(): InkTool {
    return this.#inkTool;
  }

  get selection(): readonly string[] {
    return this.#selection;
  }

  select(ids: readonly string[]): void {
    this.#selection = [...ids];
  }

  /**
   * Selects from the layers panel. A row can be chosen whatever tool is
   * active, so this finishes any typing and goes to the Select tool.
   *
   * @param how `only` to select the row's object in place of what was selected, `toggle` to add it to
   *   the selection or take it out, or `range` to select every row from the one the selection was
   *   last chosen by to this one. Which rows those are is the model's to say: see `rowRange`.
   */
  selectRow(id: string, how: 'only' | 'toggle' | 'range'): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#tool = 'select';
    // The row this selection is chosen by, for the next range to run from. A row taken out chooses none.
    let chosenBy: string | null = id;
    if (how === 'range') {
      const range = rowRange(this.page, this.#selection, id, this.#chosenBy?.selection === this.#selection ? this.#chosenBy.row : null);
      if (!range) return;
      this.#selection = range.ids;
      chosenBy = range.from;
    } else if (how === 'only') this.#selection = [id];
    else if (this.#selection.includes(id)) {
      this.#selection = this.#selection.filter((other) => other !== id);
      chosenBy = null;
    } else this.#selection = [...this.#selection, id];
    this.#chosenBy = chosenBy === null ? null : { row: chosenBy, selection: this.#selection };
  }

  /**
   * Selects everything on the page in view that can be selected on the page.
   * What that leaves out is the model's to say: see `canBeSelectedOnPage`.
   * The row in the layers panel still selects any of it on purpose.
   */
  selectAll(): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#tool = 'select';
    this.#selection = selectableOn(this.page, this.locks);
  }

  /** The selected objects, in the order they sit on the page. */
  get selectedObjects(): LessonObject[] {
    const selected = new Set(this.#selection);
    return this.page.objects.filter((object) => selected.has(object.id));
  }

  /** Removes the selected objects. Does nothing while a text box is being typed in. */
  deleteSelection(): void {
    if (this.#editing) return;
    const command = edit.deleteObjects(this.page, this.#selection, this.locks);
    if (!command) return;
    this.run(command);
    this.#selection = [];
  }

  // ---- Copy, cut, paste and duplicate ----

  /*
   * These are for preparing a lesson. What is copied, what a copy keeps and
   * where it lands are the model's to say: see `edit.copyObjects` and the
   * functions beside it. What goes on the clipboard is the text of a clip,
   * and whoever holds the clipboard puts it there and reads it back.
   */

  /** What copying the selection puts on the clipboard, or `null` if there is nothing in it to copy. */
  copySelection(): string | null {
    if (this.#mode === 'teach') return null;
    const clip = edit.copyObjects(this.page, this.#selection, this.assets);
    return clip && serializeClip(clip);
  }

  /**
   * Cuts the selection: removes it from the page, and gives what then goes on
   * the clipboard. A cut holds exactly what it removed. So it is `null`, and
   * the clipboard is to be left as it is, when nothing was removed: nothing
   * selected could be cut, or the lesson would not take the change.
   */
  cutSelection(): string | null {
    if (this.#mode === 'teach') return null;
    const cut = edit.cutObjects(this.page, this.#selection, this.assets, this.locks);
    if (!cut) return null;
    const text = serializeClip(cut.clip);
    return this.run(cut.command) ? text : null;
  }

  /**
   * Pastes what the clipboard holds onto the page in view, and selects the
   * copies with the Select tool, so that they can be dragged at once.
   * Anything on the clipboard that is not a clip is passed over without a
   * word: it was not copied from here, and is not this app's to paste.
   *
   * @param text what the clipboard holds under the clip's own type, or an empty string if it holds nothing there
   */
  paste(text: string): void {
    if (this.#mode === 'teach') return;
    const read = parseClip(text);
    if (!read.ok) {
      if (read.why === 'too-new') {
        this.#tell('What is on the clipboard was copied in a newer version of OpenPresent. This version cannot paste it.');
      }
      return;
    }
    this.#pasteClip(read.clip, null);
  }

  /**
   * Adds copies of what a clip holds to the page in view, and selects them
   * with the Select tool: where a paste lands, or with the corner of them all
   * at a point.
   */
  #pasteClip(clip: Clip, at: readonly [x: number, y: number] | null): void {
    // A picture from another lesson brings its file, which this lesson then holds too.
    this.#doc.takeAssets(clipAssets(clip));
    this.#addCopies((newId) =>
      at ? edit.placeObjects(this.page, clip, at, newId, this.#measureText) : edit.pasteObjects(this.page, clip, newId, this.#measureText),
    );
  }

  // ---- The library ----

  /*
   * Saving to the library is a copy and placing an item is a paste, so what
   * an item holds and what is put on the page are the model's to say: see
   * `model/library`. The folder the items are kept in is no part of the
   * window's lesson: see `Library`.
   */

  /** True when something selected can be saved to the library: whatever can be copied. */
  get canSaveSelection(): boolean {
    return this.#mode === 'prep' && this.selectedObjects.some(canBeCopied);
  }

  /**
   * The selection as a library item of this name: a lesson of one page that
   * holds a copy of it. `null` if nothing selected can be copied.
   */
  selectionAsItem(name: string): LessonFile | null {
    if (this.#mode === 'teach') return null;
    this.finishEditing();
    const clip = edit.copyObjects(this.page, this.#selection, this.assets);
    return clip && libraryItemOf(clip, name, this.#measureText);
  }

  /**
   * How big what an item holds is, in points: the rectangle its objects
   * cover together, which is what is put down at a point when it is dropped
   * on the page. It need not be the size of the item's page: an item made
   * elsewhere can be a small thing on a big page.
   */
  sizeOfItem(item: LessonFile): [width: number, height: number] {
    const covered = coveredBy(clipOfItem(item), this.#measureText);
    return covered ? [covered.width, covered.height] : [0, 0];
  }

  /**
   * Puts a library item on the page in view, as a paste of what it holds,
   * and selects the copies with the Select tool.
   *
   * @param at where the top-left corner of it all goes, in points, for an item dropped on the page. With `null` it lands where a paste would.
   */
  placeItem(item: LessonFile, at: readonly [x: number, y: number] | null): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#pasteClip(clipOfItem(item), at);
  }

  /** Adds a copy of each selected object beside it, and selects the copies in place of the originals. */
  duplicateSelection(): void {
    if (this.#mode === 'teach') return;
    this.#addCopies((newId) => edit.duplicateObjects(this.page, this.#selection, newId, this.#measureText));
  }

  /**
   * Runs an edit that adds copies to the page in view, then selects them with
   * the Select tool. The copies of a group are given a group of their own,
   * whose id is no object to select.
   */
  #addCopies(adding: (newId: NewCopyId) => Command | null): void {
    const added: string[] = [];
    const command = adding((kind) => {
      const id = this.#doc.newId(kind);
      if (kind === 'o') added.push(id);
      return id;
    });
    if (!command || !this.run(command)) return;
    this.#tool = 'select';
    this.#selection = added;
  }

  // ---- Groups ----

  /*
   * For preparing a lesson. What is grouped with what is the model's to say:
   * see `groups`. A click on the page selects a whole group, and a row in the
   * layers panel one member of it.
   */

  /** True when the selection is two or more objects that are not one group already. */
  get canGroup(): boolean {
    return this.#mode === 'prep' && toBeGrouped(this.page, this.#selection).length > 0;
  }

  /** True when something selected is in a group. */
  get canUngroup(): boolean {
    return this.#mode === 'prep' && groupedWith(this.page, this.#selection).length > 0;
  }

  /**
   * Makes one group of the selection, with whatever any of it was grouped
   * with. The whole group is then selected, as a click on it would select it.
   */
  groupSelection(): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    const command = edit.groupObjects(this.page, this.#selection, () => this.#doc.newId('g'));
    if (command && this.run(command)) this.#selection = wholeGroups(this.page, this.#selection, this.locks);
  }

  /** Takes the selection out of its groups, and the rest of those groups with it. What was selected stays selected. */
  ungroupSelection(): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#do(edit.ungroupObjects(this.page, this.#selection));
  }

  /**
   * What Esc does: saves a text box that is being typed in, otherwise clears
   * the selection. Either way the Select tool is left active.
   */
  escape(): void {
    if (this.#editing) this.finishEditing();
    else this.#selection = [];
    this.#tool = 'select';
  }

  // ---- Arranging ----

  /** The selected object, when exactly one is selected. */
  get onlySelected(): LessonObject | null {
    const selected = this.selectedObjects;
    return selected.length === 1 ? selected[0]! : null;
  }

  /** Sets one of the numbers typed to place or size the selected object, when exactly one is selected. */
  setFrameField(field: FrameField, value: number): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.setFrameField(this.page, object, field, value, this.#measureText, this.locks));
  }

  /** Turns the selected object to an angle typed for it, in degrees clockwise, when exactly one is selected. */
  setAngle(angle: number): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.setAngle(this.page, object, angle, this.#measureText, this.locks));
  }

  /** Flips the selected object left to right or top to bottom, when exactly one is selected and it is of a kind that is flipped. */
  flipSelection(across: Axis): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.flipObject(this.page, object, across, this.#measureText, this.locks));
  }

  /** Sets whether the selected text box hugs its words, when exactly one is selected. */
  setFitsWidth(fits: boolean): void {
    const object = this.onlySelected;
    if (object && isTextObject(object)) this.#do(edit.setFitsWidth(this.page, object, fits, this.#measureText));
  }

  /** Sets whether an object is hidden when the lesson starts. */
  setStartsHidden(id: string, hidden: boolean): void {
    this.#do(edit.setStartsHidden(this.page, id, hidden));
  }

  /** The layer the whole selection is in, or `null` if it is spread over several. */
  get selectionLayer(): LayerName | null {
    const layers = new Set(this.selectedObjects.map((object) => object.layer));
    const [only] = layers;
    return layers.size === 1 && only ? only : null;
  }

  /** Moves objects to a place in a layer, as dropping their rows in the layers panel does. */
  restack(ids: readonly string[], layer: LayerName, index: number): void {
    this.#do(edit.restackObjects(this.page, ids, layer, index, this.locks));
  }

  /** Moves the selection to the top of another layer. */
  moveSelectionToLayer(layer: LayerName): void {
    this.#do(edit.sendToLayer(this.page, this.#selection, layer, this.locks));
  }

  /** Moves the selection up or down within its layer. */
  shiftSelection(shift: StackShift): void {
    this.#do(edit.shiftObjects(this.page, this.#selection, shift, this.locks));
  }

  /** Lines the selected objects up with each other. */
  alignSelection(how: Alignment): void {
    this.#do(edit.alignObjects(this.page, this.#selection, how, this.#measureText, this.locks));
  }

  /** True when something selected could be centred on the page: whether it could is the model's to say. */
  get canCentreSelection(): boolean {
    return toBeCentred(this.page, this.#selection, this.#measureText, this.locks).length > 0;
  }

  /** Puts the selected objects, as one block, in the middle of the page: across it or down it. */
  centreSelection(axis: Axis): void {
    this.#do(edit.centreOnPage(this.page, this.#selection, axis, this.#measureText, this.locks));
  }

  /** Spaces the selected objects out evenly. */
  distributeSelection(axis: Axis): void {
    this.#do(edit.distributeObjects(this.page, this.#selection, axis, this.#measureText, this.locks));
  }

  /** Removes the class ink from the page in view, and nothing else on its class layer. */
  clearClassInk(): void {
    this.#do(edit.wipeClassInk(this.page));
  }

  /** True when the page in view has something moved in class, or anything on its class layer, to put back for the next class. */
  get canResetPage(): boolean {
    return edit.resetPage(this.page) !== null;
  }

  /**
   * Takes the page in view back to how it was prepared, for the next class:
   * what was moved while teaching goes back, and the class layer is emptied.
   */
  resetPage(): void {
    this.#do(edit.resetPage(this.page));
  }

  /** True when any page of the lesson has something moved in class, or anything on its class layer, to put back for the next class. */
  get canResetLesson(): boolean {
    return edit.resetLesson(this.lesson) !== null;
  }

  /**
   * Takes every page of the lesson back to how it was prepared, for the next
   * class, as one step. A text box that is being typed in is finished first,
   * as before a lock is changed: the typing is one step and the reset another.
   */
  resetLesson(): void {
    this.finishEditing();
    this.#do(edit.resetLesson(this.lesson));
  }

  /** Runs an edit, unless there turned out to be nothing to do. */
  #do(command: Command | null): void {
    if (command) this.run(command);
  }

  // ---- Locks ----

  /** Whether locks hold, or are being ignored for a moment. They are only ever ignored while preparing. */
  get locks(): Locks {
    return this.#ignoringLocks ? 'ignored' : 'kept';
  }

  /**
   * Ignores locks while preparing, so that locked objects can be picked up and moved, or holds them again.
   *
   * Whatever changes a lock, here and below, first finishes a text box that is being typed in, and
   * keeps what was typed. So typing never goes on under a lock that was not there when it began: a
   * box locked while it is typed in, or one begun with locks ignored and then held again.
   */
  ignoreLocks(ignoring: boolean): void {
    this.finishEditing();
    if (this.#mode === 'prep') this.#ignoringLocks = ignoring;
  }

  /** Locks an object, or unlocks it. */
  setLocked(id: string, locked: boolean): void {
    this.finishEditing();
    this.#do(edit.setLocked(this.page, [id], locked));
  }

  /** True when something on the page in view is not locked. */
  get canLockPage(): boolean {
    return this.#lockPage(true) !== null;
  }

  /** True when something on the page in view is locked. */
  get canUnlockPage(): boolean {
    return this.#lockPage(false) !== null;
  }

  /** Locks everything on the page in view, or unlocks it all. Class ink has no padlock, and is left as it is. */
  lockPage(locked: boolean): void {
    this.finishEditing();
    this.#do(this.#lockPage(locked));
  }

  #lockPage(locked: boolean): Command | null {
    return edit.setLocked(
      this.page,
      this.page.objects.map((object) => object.id),
      locked,
    );
  }

  // ---- Text ----

  get isEditing(): boolean {
    return this.#editing !== null;
  }

  /** The saved object that is being edited in place: a text box typed in, if it is not a new one, or a picture being cropped. */
  get editingObjectId(): string | null {
    return this.#editing?.objectId ?? this.#cropping?.objectId ?? null;
  }

  beginEditing(handle: EditingHandle, objectId: string | null, style: TextStyle): void {
    this.finishEditing();
    this.#editing = { handle, objectId };
    this.#draftStyle = { ...style };
    this.#selection = objectId ? [objectId] : [];
  }

  endEditing(): void {
    this.#editing = null;
    this.#draftStyle = null;
  }

  finishEditing(): void {
    this.#editing?.handle.commit();
    this.keepCrop();
  }

  // ---- Cropping a picture ----

  beginCropping(handle: CroppingHandle, objectId: string): void {
    this.finishEditing();
    this.#cropping = { handle, objectId };
    this.#selection = [objectId];
    // The window is brought up to date here and now. A crop is dropped when the page changes under it, and
    // the page can have changed just before it began, by a typed number its field then applied: that is not under it.
    flushSync();
  }

  endCropping(): void {
    this.#cropping = null;
  }

  /**
   * Saves the crop of a picture that is being cropped, if one is, and leaves
   * a text box being typed in alone. A shortcut that does its work while a
   * text box is typed in, or leaves the box its key, still keeps a crop
   * before it does anything: see `App`.
   */
  keepCrop(): void {
    this.#cropping?.handle.commit();
  }

  /** True when the text controls have something to act on. */
  get showsTextControls(): boolean {
    return this.#tool === 'text' || this.#editing !== null || this.#selectedText.length > 0;
  }

  get textStyle(): TextStyle {
    if (this.#draftStyle) return this.#draftStyle;
    const [first] = this.#selectedText;
    return first ? textStyleOf(first) : this.#textDefaults;
  }

  /**
   * Changes text formatting: of the box being typed in, else of the selected
   * text boxes. It also becomes the formatting new boxes start with.
   */
  setTextStyle(change: Partial<TextStyle>): void {
    this.#textDefaults = { ...this.#textDefaults, ...change };

    if (this.#editing && this.#draftStyle) {
      this.#draftStyle = { ...this.#draftStyle, ...change };
      this.#editing.handle.restyle(this.#draftStyle);
      return;
    }

    this.#do(edit.restyleText(this.page, this.#selection, change, this.#measureText));
  }

  get #selectedText(): TextObject[] {
    return this.selectedObjects.filter(isTextObject);
  }

  // ---- Shapes ----

  /** True when the shape controls have something to act on. */
  get showsShapeControls(): boolean {
    return this.#tool === 'shape' || this.selectedPainted.length > 0;
  }

  get selectedShapes(): ShapeObject[] {
    return this.selectedObjects.filter(isShapeObject);
  }

  /**
   * The selected objects that are painted with a fill and an outline, which
   * the shape controls set: shapes and polygons. Which kinds those are is the
   * model's to say.
   */
  get selectedPainted(): LessonObject[] {
    return this.selectedObjects.filter((object) => paintOf(object) !== null);
  }

  /** The fill and outline in force: the first selected shape's or polygon's, else what the next one drawn gets. */
  get paint(): Paint {
    const [first] = this.selectedPainted;
    return (first && paintOf(first)) ?? this.#paintDefaults;
  }

  /** Changes the fill and outline of the selected shapes and polygons. It also becomes what the next one drawn gets. */
  setPaint(change: Partial<Paint>): void {
    this.#paintDefaults = { ...this.#paintDefaults, ...change };
    this.#do(edit.restyleShapes(this.page, this.#selection, change));
  }

  /** What the Shape tool draws next: a kind of shape, or a polygon. */
  get shapeToDraw(): ShapeToDraw {
    return this.#shapeToDraw;
  }

  /**
   * Chooses what the Shape tool draws next. A kind of shape is also what the
   * selected shapes become. A polygon, of either sort, is only drawn: nothing becomes one.
   */
  setShapeToDraw(what: ShapeToDraw): void {
    this.#shapeToDraw = what;
    if (what !== 'polygon' && what !== 'freeform') this.#do(edit.restyleShapes(this.page, this.#selection, { shape: what }));
  }

  /**
   * The kind to show as chosen in the shape controls. With the Shape tool in
   * hand it is what a drag would draw, whatever is selected: a drag lets go
   * of the selection and draws that. Otherwise it is the first selected
   * shape's kind, which is what the buttons would change, or `null` when
   * nothing selected has one, as a polygon has none.
   */
  get shapeKindShown(): ShapeToDraw | null {
    if (this.#tool === 'shape') return this.#shapeToDraw;
    return this.selectedShapes[0]?.shape ?? null;
  }

  /** How many equal sides the next polygon drawn by a drag has. */
  get polygonSides(): number {
    return this.#polygonSides;
  }

  /** Sets how many sides the next polygon has. A number it cannot have is passed over. */
  setPolygonSides(sides: number): void {
    if (isSideCount(sides)) this.#polygonSides = sides;
  }

  /** The selected shape's label, or an empty string. */
  get shapeLabel(): string {
    return this.selectedShapes[0]?.label ?? '';
  }

  /** Sets the label of the selected shapes. An empty label removes it. */
  setShapeLabel(label: string): void {
    this.#do(edit.labelShapes(this.page, this.#selection, label));
  }

  // ---- Pictures ----

  /**
   * Puts a picture on a page, and selects it with the Select tool, so that it
   * can be dragged at once. Its file is in the lesson's assets already: see
   * `Pictures`, which takes the file in. Nothing happens while teaching.
   *
   * @param at where its middle goes, in points, or `null` for the middle of the page
   * @param pageId the page it is for, which was in view when its file was given. If that page has gone, so has the reason for it.
   */
  addPicture(stored: StoredPicture, at: readonly [x: number, y: number] | null, pageId: string): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    const page = this.lesson.pages.find((each) => each.id === pageId);
    if (!page) return;
    const id = this.#doc.newId('o');
    if (!this.run(edit.addPicture(page, id, stored, at, this.#measureText))) return;
    // It is selected only where it can be seen.
    if (pageId !== this.#pageId) return;
    this.#tool = 'select';
    this.#selection = [id];
  }

  // ---- Notices ----

  /** Something the teacher needs to be told, such as a file that would not open. */
  get notice(): string | null {
    return this.#notice;
  }

  /**
   * @param about for a notice that says a save to a place failed, or saved only some of the lesson: the place,
   *   which is the file or the place of an add-on's. The next save to that place that is recorded makes such a
   *   notice untrue, and takes it away: a lesson that is saved there is not left beside a notice that it was
   *   not. A save recorded in any other place leaves it, since it is still so of the place it names.
   */
  showNotice(message: string, about?: { saveTo: object }): void {
    this.#tell(message, about?.saveTo);
  }

  /**
   * Tells the teacher that a save failed. What happened is always told. What they can do about it is told only
   * while the lesson the save was of is still the one in the window: by the time a slow save fails, the teacher
   * may have put another lesson there, and advice about "the lesson in this window" would then be about the
   * wrong lesson.
   *
   * @param pressed the press the save was for: `pressSave`
   * @param failure what happened, and what the teacher can do about it with the lesson, if anything
   * @param saveTo the place the save was to, if it got as far as having one: see `showNotice`
   */
  tellSaveFailed(pressed: Pressed, failure: { message: string; advice?: string }, saveTo?: object): void {
    if (!this.holds(pressed)) return this.#tell(failure.message);
    this.#tell(failure.advice ? `${failure.message} ${failure.advice}` : failure.message, saveTo);
  }

  dismissNotice(): void {
    this.#tell(null);
  }

  #tell(message: string | null, ofSaveTo: object | null = null): void {
    this.#notice = message;
    this.#noticeOfSaveTo = message === null ? null : ofSaveTo;
  }

  #listen(): () => void {
    const doc = this.#doc;
    return doc.subscribe(() => {
      // A change, or the undoing of one, can add a page, take away the page in
      // view, or move it. Which page is then shown is the model's to say.
      const pageIds = doc.lesson.pages.map((page) => page.id);
      const inView = pageInViewAfter(this.#pageIds, pageIds, this.#pageId);
      this.#pageIds = pageIds;
      if (inView !== this.#pageId) {
        this.#pageId = inView;
        this.#selection = [];
        this.#coverEdge = COVERS_ALL;
      }
      // It can also remove objects that were selected.
      const page = doc.lesson.pages.find((each) => each.id === inView);
      const onPage = new Set(page?.objects.map((object) => object.id));
      if (this.#selection.some((id) => !onPage.has(id))) {
        this.#selection = this.#selection.filter((id) => onPage.has(id));
      }
      this.#revision++;
    });
  }
}
