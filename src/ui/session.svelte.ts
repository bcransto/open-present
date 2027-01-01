import { flushSync } from 'svelte';
import { clipAssets, isShapeObject, isTextObject, parseClip, serializeClip, writeLessonFile } from '../format';
import type {
  AssetMap,
  Clip,
  Jump,
  LayerName,
  Lesson,
  LessonFile,
  LessonObject,
  Page,
  ShapeObject,
  TextMarks,
  TextObject,
} from '../format';
import {
  COVERS_ALL,
  CommandError,
  DEFAULT_INK_STYLES,
  AS_CLASS_STARTS,
  asPagesStart,
  DEFAULT_PAINT,
  HAND,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_SIDES,
  DEFAULT_TEXT_STYLE,
  LessonDocument,
  blankLesson,
  canBeCopied,
  clipOfItem,
  coveredBy,
  edit,
  findObject,
  groupedWith,
  hasMark,
  hiddenOn,
  inkStyleOf,
  isSideCount,
  libraryItemOf,
  markedOf,
  marksAt,
  pageInViewAfter,
  pageNumbered,
  paintOf,
  rowRange,
  selectableOn,
  textStyleOf,
  toBeCentred,
  toBeGrouped,
  wholeGroups,
  linkFrom,
  sheetsToPrint,
  tapOn,
  whyNoTap,
} from '../model';
import type {
  Alignment,
  Axis,
  Command,
  DocumentOptions,
  DraftColor,
  DraftLink,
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
  PrintChoices,
  PrintedSheet,
  ShapeToDraw,
  TextMark,
  ClassSoFar,
  CopiedFrom,
  StackShift,
  StoredPicture,
  SavePoint,
  TextMeasurer,
  TextStyle,
} from '../model';
import { titleFromFileName } from '../model';
import { isTextTarget } from '../text-target';
import { TOOLS_IN, toolAfterMaking } from '../tools/types';
import { FITTED, limitZoom, zoomStepped } from '../view/zoom';
import { ERASER_SIZE, NEW_TEXT_BOX_WIDTH } from '../settings/core';
import { NOT_OF_KEEPING, Saving } from '../saving/rule';
import type { OfKeeping, PressNumber, ToDo, WriteNumber } from '../saving/rule';
import type { FileOnThisMac } from '../storage/disk';
import { ElsewhereError } from './elsewhere';
import type { Elsewhere, KeepNew, KeptElsewhere, NewPlace, Saved } from './elsewhere';
import { openInNewTab } from './new-tab';
import type { Settings } from './settings.svelte';
import type { CroppingHandle, EditingHandle, Mode, ToolId, Workspace } from '../tools/types';

/** What a session has to be given, because it cannot work it out from the lesson. */
interface SessionOptions {
  /** How big a text box is when drawn. Whatever draws the page supplies it. */
  measureText: TextMeasurer;
  /** Whether the revealer starts on, as it was left on this Mac. Left out, it starts off. */
  revealer?: boolean;
  /** The colour and width each holder of a pen draws with, and highlights with, as they were left on this Mac. Left out, all start the same. */
  inkStyles?: InkStyles;
  /** This Mac's settings. */
  settings: Settings;
  /**
   * Opens a web address in a new tab, for a tap on an object that opens one, and says whether the browser let
   * it. Left out, the browser's own: see `openInNewTab`.
   */
  openTab?: (address: string) => boolean;
}

/** Anywhere a lesson can be saved: a file on this Mac, a place an add-on keeps lessons in, or one it is yet to make. */
type Place = FileOnThisMac | Elsewhere | NewPlace;

/** What the session saves to files on this Mac with. It is given them, so that it reaches for no disk itself. */
interface FileHands {
  /**
   * Asks the teacher for a file to save to. Resolves to `null` if none was chosen.
   *
   * @throws an error whose message is fit to tell the teacher, if they could not be asked
   */
  where(): Promise<FileOnThisMac | null>;
  /**
   * Replaces what is in a file. It is given no time limit, since a write that was given up could still land.
   *
   * @param slow to be called if the write is taking long, with words for the teacher: what is happening, and what they can do meanwhile
   */
  write(file: FileOnThisMac, bytes: Uint8Array, slow: (message: string, advice: string) => void): Promise<void>;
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
  /** The file on disk the lesson is saved as, once it has been saved or opened. */
  #file = $state.raw<FileOnThisMac | null>(null);
  /** Where the lesson is kept instead of in a file, if an add-on opened it from a place of its own. */
  #elsewhere = $state.raw<Elsewhere | null>(null);
  /** What is done each time a save of the lesson is recorded: see `whenSaved`. */
  #whenSaved: (() => void) | null = null;
  /** Whether the lesson in the window is one that was left behind, taken up as this window opened: see `leftBehind`. */
  #leftBehind = false;
  /** The rule of saving, which is told everything that happens to do with saving, and says what is to be done: see `#carryOut`. */
  readonly #saving = new Saving<LessonDocument, Place, SavePoint>(this.#doc, null, this.#doc.savePoint, null);
  /** What the session saves to files on this Mac with, once the File menu has given it: `saveFilesWith`. */
  #hands: FileHands | null = null;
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
   * What taps have shown and hidden while teaching, and the pages they have
   * jumped from. It lasts for the teaching session and is never saved: the
   * lesson keeps only how each object starts.
   */
  #class = $state.raw<ClassSoFar>(AS_CLASS_STARTS);
  /**
   * The text of what this window last copied or cut, if it was from the
   * lesson that is open. A paste of that very text is a paste within the
   * lesson, which keeps what only makes sense there: see `edit.pasteObjects`.
   * The clipboard itself cannot say where its text came from.
   */
  #copiedHere: string | null = null;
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
  /** The marks at the caret of the text box being typed in, or of the words selected in it, as the box last told them. */
  #draftMarks = $state.raw<TextMarks>({});
  /** What the control for a web link on words shows, as the box being typed in last told it. `null` with no box open. */
  #draftLink = $state.raw<DraftLink | null>(null);
  /** What the control for a color shows, as the text box being typed in last said it. `null` with none open. */
  #draftColor = $state.raw<DraftColor | null>(null);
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
  readonly #openTab: (address: string) => boolean;

  constructor(options: SessionOptions) {
    this.#measureText = options.measureText;
    this.#settings = options.settings;
    this.#openTab = options.openTab ?? ((address) => openInNewTab(address));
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
      handle?: FileOnThisMac | null;
      elsewhere?: Elsewhere | null;
      keptElsewhere?: KeptElsewhere | null;
      leftBehind?: boolean;
      pageIndex?: number;
      mode?: Mode;
    } = {},
  ): void {
    this.finishEditing();
    if (source.mode) this.setMode(source.mode);
    this.#stopListening();
    this.#doc = new LessonDocument(file, source);
    this.#class = AS_CLASS_STARTS;
    this.#copiedHere = null;
    this.#highlightId = null;
    this.#ignoringLocks = false;
    this.#file = source.handle ?? null;
    this.#elsewhere = source.handle ? null : (source.elsewhere ?? null);
    this.#leftBehind = source.leftBehind === true;
    const said = source.handle || this.#elsewhere ? null : (source.keptElsewhere ?? null);
    this.#saidKeptElsewhere = said && (() => said);
    this.#pageIds = file.lesson.pages.map((page) => page.id);
    this.#pageId = this.#pageIds[Math.min(Math.max(0, source.pageIndex ?? 0), this.#pageIds.length - 1)]!;
    this.#selection = [];
    this.#coverEdge = COVERS_ALL;
    // Whatever was said was said of the lesson that has left, and whatever was to be saved of it is let go.
    this.#carryOut(this.#saving.on({ is: 'opened', lesson: this.#doc, kept: this.#file ?? this.#elsewhere, at: this.#doc.savePoint, saved: this.#doc.isDirty ? null : { at: this.#doc.savePoint } }));
    // Every lesson opens with its page fitted. The zoom is no part of a lesson, and is kept nowhere.
    this.#zoom = FITTED;
    this.#revision++;
    this.#stopListening = this.#listen();
  }

  /** The file the lesson is saved as, or `null` if it has never been saved. */
  get file(): FileOnThisMac | null {
    return this.#file;
  }

  /** Where the lesson is kept instead of in a file on this Mac, or `null` if it is kept in a file or nowhere yet. */
  get elsewhere(): Elsewhere | null {
    return this.#elsewhere;
  }

  /**
   * True if the lesson in the window is one that was left behind with its changes, and that this window took
   * up as it opened. Another window, now gone, left it, or this one did as it began a new lesson. The teacher
   * did not ask for it back, so whatever takes the lesson up may want to say what it is.
   */
  get leftBehind(): boolean {
    return this.#leftBehind;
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
    this.#carryOut(this.#saving.on({ is: 'taken-up', place: elsewhere }));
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
    this.#carryOut(this.#saving.on({ is: 'let-go', place: elsewhere }));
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
    this.showNotice('This lesson was saved by a newer version of OpenPresent. It is open read-only.', NOT_OF_KEEPING);
    return true;
  }

  /** True for a lesson this version cannot save, which the teacher is then told. Asked before the teacher is asked where to save it. */
  refusesSaving(): boolean {
    if (!this.#doc.readOnly) return false;
    this.showNotice('This lesson was saved by a newer version of OpenPresent, and this version cannot save it.', NOT_OF_KEEPING);
    return true;
  }

  // ---- Saving ----
  //
  // What is saved where, and what the window then says, is decided by the rule of saving, which is pure and is
  // held to its contract by a test of its own: `src/saving/rule.ts`. Everything here only tells that rule what
  // happened and carries out what it answers. Nothing here decides anything about saving.

  /** Gives the session the hands it saves to files on this Mac with: the File menu's. */
  saveFilesWith(hands: FileHands): void {
    this.#hands = hands;
  }

  /** Save: to where the lesson is kept, or for one kept nowhere, to wherever the teacher then says. */
  save(): void {
    this.#press('save');
  }

  /** Save As: to a file on this Mac that the teacher chooses. */
  saveAs(): void {
    this.#press('save-as');
  }

  /**
   * Saves the lesson as new in a place of an add-on's, if one keeps new lessons: `offerToKeepNew`.
   *
   * @param place where, if the teacher has said already: nothing is then asked
   */
  saveNew(place?: NewPlace): void {
    this.#press('save-new', place);
  }

  /**
   * Words still being typed in a text box are taken into the lesson here, and the box is closed, as a picture
   * being cropped is kept as it is: at the press, which is a time the teacher chose, and at no later time. A
   * save that waits its turn does not close a box the teacher has begun since. It would close mid-word, and
   * the letters typed next would go to the page as shortcuts.
   */
  #press(what: 'save' | 'save-as' | 'save-new', place?: NewPlace): void {
    this.finishEditing();
    if (this.refusesSaving()) return;
    this.#carryOut(this.#saving.on({ is: 'pressed', what, at: this.#doc.savePoint }), place);
  }

  /**
   * Does what the rule of saving says is to be done.
   *
   * @param place where a press is to save, if that is known as it is made: it answers what the rule would have asked
   */
  #carryOut(todo: ToDo<LessonDocument, Place, SavePoint>[], place?: NewPlace): void {
    for (const each of todo) {
      if (each.do === 'ask' && place) this.#carryOut(this.#saving.on({ is: 'chosen', press: each.press, place, at: this.#doc.savePoint }));
      else if (each.do === 'ask') this.#ask(each.press, each.how);
      else if (each.do === 'write') void this.#write(each.write, each.place);
      else if (each.do === 'saved') this.#savedIn(each.place as FileOnThisMac | Elsewhere, each.at);
      else if (each.do === 'unsaved') this.#doc.markUnsaved();
      else if (each.do === 'notice') this.#notice = each.text;
      else this.#whenSaved?.();
    }
  }

  /** Asks the teacher where a press is to save, and tells the rule what they chose. */
  #ask(press: PressNumber, how: 'anywhere' | 'save-as' | 'save-new'): void {
    // Save As is always a file on this Mac. A lesson kept nowhere is an add-on's to keep, if one keeps new lessons.
    const keepNew = how === 'save-as' ? null : this.#keepNew;
    const asking: Promise<FileOnThisMac | NewPlace | null> = keepNew ? keepNew() : how === 'save-new' || !this.#hands ? Promise.resolve(null) : this.#hands.where();
    const answer = (place: FileOnThisMac | NewPlace | null, failed: { message?: string; advice?: string; by?: object; onceGone?: string } = {}): void =>
      this.#carryOut(this.#saving.on(place ? { is: 'chosen', press, place, at: this.#doc.savePoint } : { is: 'not-chosen', press, ...failed }));
    void asking.then((place) => answer(place), (error: unknown) => {
      // The File menu's hands fail with words for the teacher, and so does an add-on's way of keeping a new lesson where it
      // has words for it (`ElsewhereError`). They are told as a save that failed, of no place, so that a later save that works
      // takes them away. Anything else an add-on fails with is for whoever mends it.
      if (keepNew && error instanceof ElsewhereError) return answer(null, { message: error.message, advice: error.advice, by: error.by, onceGone: error.onceGone });
      const worded = !keepNew && error instanceof Error;
      if (!worded) console.error(error);
      answer(null, { message: worded ? error.message : undefined });
    });
  }

  /**
   * Writes the lesson that is in the window now to a place, and tells the rule how that ended. What is written
   * has the title the name of its file gives it. Nothing of the lesson in the window is changed here: a save
   * can fail, and the lesson is then as it was, name and all.
   */
  async #write(write: WriteNumber, place: Place): Promise<void> {
    const lesson = this.#doc;
    let how: { worked: true; as?: Elsewhere } | { worked: false; message: string; advice?: string; of?: OfKeeping<Place>; by?: object; onceGone?: string };
    let after: Saved | undefined;
    try {
      const bytes = writeLessonFile({ lesson: { ...this.lesson, title: titleFromFileName(place.name) }, assets: this.assets });
      if ('make' in place) {
        const made = await place.make(bytes);
        how = { worked: true, as: made.place };
        after = made.after;
      } else if ('save' in place) {
        after = (await place.save(bytes)) ?? undefined;
        how = { worked: true };
      } else {
        await this.#hands!.write(place, bytes, (message, advice) => this.#carryOut(this.#saving.on({ is: 'slow', write, message, advice })));
        how = { worked: true };
      }
    } catch (error) {
      // An error written for the teacher says what happened, and what they can do about it: `DiskError`, `ElsewhereError`.
      const advice = error instanceof Error ? (error as { advice?: unknown }).advice : undefined;
      if (typeof advice !== 'string') console.error(error);
      const { of, by, onceGone } = error as { of?: OfKeeping<Place>; by?: object; onceGone?: string };
      how = typeof advice === 'string' ? { worked: false, message: (error as Error).message, advice, of, by, onceGone } : { worked: false, message: `“${place.name}” could not be saved.` };
    }
    this.#carryOut(this.#saving.on({ is: 'ended', write, how, at: this.#doc.savePoint }));
    const into = how.worked ? (how.as ?? place) : null;
    after?.(this.#doc === lesson && into !== null && (this.#file ?? this.#elsewhere) === into);
  }

  /**
   * The lesson in the window is kept in this place, and was saved there as it stood at this point. Its title
   * follows its file's name there, as the title in what was written does. Changed since, it is still not saved.
   */
  #savedIn(place: FileOnThisMac | Elsewhere, at: SavePoint): void {
    if ('save' in place) {
      this.#file = null;
      this.#elsewhere = place;
    } else {
      this.#file = place;
      this.#elsewhere = null;
      this.#saidKeptElsewhere = null;
    }
    this.#doc.retitle(titleFromFileName(place.name));
    this.#doc.markSaved(at);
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
      this.showNotice(error.message, NOT_OF_KEEPING);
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

  /** The page in view. A lesson always has one. */
  get page(): Page {
    return pageNumbered(this.lesson, this.pageIndex + 1);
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
    // Each time teaching starts, everything is as the lesson says it starts, and there is nowhere to go back to.
    this.#class = AS_CLASS_STARTS;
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

  // ---- Printing ----

  /**
   * The sheets this lesson is printed as, with what is chosen: `sheetsToPrint`
   * in the model, from the page in view and the class being taught. Only a
   * window that is teaching has anything that taps have shown or hidden.
   */
  sheetsToPrint(choices: PrintChoices): PrintedSheet[] {
    return sheetsToPrint(this.lesson, choices, { pageIndex: this.pageIndex, class: this.#class });
  }

  // ---- Tap actions ----

  /**
   * Ids of the objects on the page in view that are not showing right now.
   * Only while teaching: while preparing, everything shows, hidden objects faintly.
   */
  get hiddenNow(): ReadonlySet<string> {
    void this.#revision;
    return this.#mode === 'teach' ? hiddenOn(this.page, this.#class.shown) : new Set();
  }

  /**
   * True if a tap on this object on the page in view does something: only while teaching, and then as the model's rule says.
   *
   * @param letter the place in a text box's words of the letter the tap is on, if the page says it is on one
   */
  canTap(objectId: string, letter?: number): boolean {
    void this.#revision;
    const object = findObject(this.page, objectId);
    return this.#mode === 'teach' && object !== undefined && whyNoTap(this.#class, this.lesson, object, letter) === null;
  }

  /**
   * Taps an object on the page in view, while teaching. What that does is the
   * model's to say (`tapOn`). What is left to do here is what only a window
   * can: turn to the page a jump lands on, and open a web address.
   */
  tap(objectId: string, letter?: number): void {
    const object = findObject(this.page, objectId);
    if (this.#mode !== 'teach' || !object) return;
    const tap = tapOn(this.#class, this.lesson, object, letter);
    this.#class = tap.then;
    if (tap.does === 'jump') this.#turnTo(this.lesson.pages.indexOf(tap.to));
    if (tap.does === 'link') this.#open(tap.address);
  }

  /** Adds an object to the ones the selected object shows or hides when tapped, or takes it out. */
  setTapTarget(targetId: string, included: boolean): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.setTapTarget(this.page, object, targetId, included));
  }

  /** Has a tap on the selected object go to a page: a place among the pages, or a page chosen by its id. */
  setJump(jump: Jump): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.setJump(this.lesson, this.page, object, jump));
  }

  /**
   * Has a tap on the selected object open a web address, from what was typed
   * for one. What can be an address is the model's to say (`linkFrom`).
   *
   * @returns why what was typed cannot be a web address, in words for the teacher, or `null` if it was taken
   */
  setLink(typed: string): string | null {
    const object = this.onlySelected;
    if (!object) return null;
    const link = linkFrom(typed);
    if (!link.ok) return link.why;
    this.#do(edit.setLink(this.page, object, link.address));
    return null;
  }

  /** Has a tap on the selected object do nothing, whatever it did. */
  clearTapAction(): void {
    const object = this.onlySelected;
    if (object) this.#do(edit.clearTapAction(this.page, object));
  }

  /**
   * Opens the web address the selected object opens when tapped, while the
   * lesson is prepared: the Open button beside the address. A link is never
   * opened but by a tap while teaching or by this.
   */
  openLink(): void {
    const address = this.onlySelected?.link;
    if (address !== undefined) this.#open(address);
  }

  /** Opens a web address in a new tab, and tells the teacher if the browser would not. */
  #open(address: string): void {
    if (this.#openTab(address)) return;
    this.showNotice('The browser stopped the web link from opening. Allow pop-ups for OpenPresent in the browser, then try again.', NOT_OF_KEEPING);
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

  made(id: string): void {
    if (this.#mode === 'prep') this.#selection = [id];
    this.#tool = toolAfterMaking(this.#tool);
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
    if (!clip) return null;
    this.#copiedHere = serializeClip(clip);
    return this.#copiedHere;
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
    if (!this.run(cut.command)) return null;
    this.#copiedHere = text;
    return text;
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
        this.showNotice('What is on the clipboard was copied in a newer version of OpenPresent. This version cannot paste it.', NOT_OF_KEEPING);
      }
      return;
    }
    this.#pasteClip(read.clip, null, text === this.#copiedHere ? 'this-lesson' : 'elsewhere');
  }

  /**
   * Adds copies of what a clip holds to the page in view, and selects them
   * with the Select tool: where a paste lands, or with the corner of them all
   * at a point.
   */
  #pasteClip(clip: Clip, at: readonly [x: number, y: number] | null, from: CopiedFrom = 'elsewhere'): void {
    // A picture from another lesson brings its file, which this lesson then holds too.
    this.#doc.takeAssets(clipAssets(clip));
    this.#addCopies((newId) =>
      at ? edit.placeObjects(this.page, clip, at, newId, this.#measureText) : edit.pasteObjects(this.page, clip, newId, this.#measureText, from),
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
   * What Esc does: finishes a text box that is being typed in, otherwise puts
   * down the tool in hand for the Select tool, with what it made still
   * selected, otherwise clears the selection.
   */
  escape(): void {
    if (this.#editing) this.finishTyping();
    else if (this.#tool === 'select') this.#selection = [];
    else this.#tool = 'select';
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

  /*
   * A reset puts pages back as they start, for the next class. That is one
   * rule, `#reset`, in two parts. What a class left in the lesson, which is
   * saved, is taken out as one step that can be undone: what was drawn in
   * class and how far things were dragged (`edit.resetPage`). What it left
   * in this window only, which is never saved, is simply put back: what taps
   * showed and hid (`asPagesStart`), and the revealer's cover, which goes
   * back over the whole page. Reset Page is the rule for the page in view
   * and Reset Lesson for every page. Reset Lesson also empties the trail of
   * jumps, which is of the lesson and of no one page.
   */

  /** True when a reset of these pages has anything to put back: in the lesson, or of what only this window holds. */
  #canReset(pages: readonly Page[], inLesson: Command | null): boolean {
    void this.#revision;
    return inLesson !== null || asPagesStart(this.#class, pages) !== this.#class || (this.cover !== null && this.cover !== COVERS_ALL);
  }

  #reset(pages: readonly Page[], inLesson: Command | null): void {
    this.#class = asPagesStart(this.#class, pages);
    this.#coverEdge = COVERS_ALL;
    this.#do(inLesson);
  }

  /** True when the page in view has anything to put back for the next class: something moved in class, anything on its class layer, something a tap showed or hid, or the revealer's cover pulled down. */
  get canResetPage(): boolean {
    return this.#canReset([this.page], edit.resetPage(this.page));
  }

  /**
   * Takes the page in view back to how it starts, for the next class: what
   * was moved while teaching goes back, the class layer is emptied, and what
   * taps showed and hid on it is as the lesson says it starts.
   */
  resetPage(): void {
    this.#reset([this.page], edit.resetPage(this.page));
  }

  /** True when any page of the lesson has anything to put back for the next class, as `canResetPage` says of one, or a tap has jumped from a page. */
  get canResetLesson(): boolean {
    return this.#class.trail.length > 0 || this.#canReset(this.lesson.pages, edit.resetLesson(this.lesson));
  }

  /**
   * Takes every page of the lesson back to how it starts, for the next
   * class. What that takes out of the lesson is one step. A text box that is
   * being typed in is finished first, as before a lock is changed: the
   * typing is one step and the reset another.
   */
  resetLesson(): void {
    this.finishEditing();
    // The next class has not jumped anywhere yet, so it has nowhere to go back to.
    this.#class = { ...this.#class, trail: [] };
    this.#reset(this.lesson.pages, edit.resetLesson(this.lesson));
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

  showTextMarks(marks: TextMarks, link: DraftLink, color: DraftColor): void {
    this.#draftMarks = marks;
    this.#draftLink = link;
    this.#draftColor = color;
  }

  endEditing(): void {
    this.#editing = null;
    this.#draftStyle = null;
    this.#draftMarks = {};
    this.#draftLink = null;
    this.#draftColor = null;
  }

  finishEditing(): void {
    this.#editing?.handle.commit();
    this.keepCrop();
  }

  /** Takes back the last step of what was typed in the text box that is open. With none open, nothing. */
  undoTyping(): void {
    this.#editing?.handle.undo();
  }

  /** Puts back the step of typing last taken back in the text box that is open. */
  redoTyping(): void {
    this.#editing?.handle.redo();
  }

  finishTyping(): void {
    this.finishEditing();
    this.#tool = toolAfterMaking(this.#tool);
  }

  leaveField(): void {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement) || !isTextTarget(field)) return;
    // A field applies what was typed as it loses the keyboard, as it does for Enter: see `fields.ts`.
    field.blur();
    // What that changed on the page is not to be taken for something that overtook what is begun next.
    flushSync();
  }

  // ---- Cropping a picture ----

  beginCropping(handle: CroppingHandle, objectId: string): void {
    this.finishEditing();
    this.#cropping = { handle, objectId };
    this.#selection = [objectId];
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

  /**
   * What the control for the color of text shows. While a box is typed in,
   * the color at its caret or of the words selected in it, with no color
   * where those are of more than one, which it says, or are drawn as a web
   * link is. Otherwise the color of the first selected text box, and with
   * none selected, the color new boxes start with.
   */
  get textColor(): DraftColor {
    return this.#draftColor ?? { color: this.textStyle.color, mixed: false };
  }

  /**
   * A color picked by the control for the color of text. In the box being
   * typed in it is for words, and the box's to act on: the words selected,
   * or what is typed next. It is not the color of that box as a whole, nor
   * what new boxes start with, as a mark pressed there is not. Otherwise it
   * is formatting as any other is: of the selected text boxes, each as a
   * whole, and of new boxes.
   */
  setTextColor(color: string): void {
    if (this.#editing) this.#editing.handle.color(color);
    else this.setTextStyle({ color });
  }

  /**
   * The marks the buttons for them show. While a box is typed in, those at
   * its caret or of the words selected in it. Otherwise those that every
   * letter of the first selected text box has, and with none selected, the
   * bold and italic that new boxes start with.
   */
  get textMarks(): TextMarks {
    if (this.#editing) return this.#draftMarks;
    const [first] = this.#selectedText;
    if (first) return marksAt(markedOf(first), 0, first.text.length);
    return { bold: this.#textDefaults.bold, italic: this.#textDefaults.italic };
  }

  /**
   * True if pressing a mark would do something. In a box being typed in,
   * any mark. Bold, italic and underline also go on the whole of each
   * selected text box, and bold and italic are set for new boxes with the
   * Text tool. Below and above the line are for letters, so for an open box.
   */
  canToggleTextMark(mark: TextMark): boolean {
    if (this.#editing) return true;
    if (mark === 'sub' || mark === 'super') return false;
    return this.#selectedText.length > 0 || (mark !== 'underline' && this.#tool === 'text');
  }

  /**
   * A mark pressed, by its button or its keys. In the box being typed in it
   * is the box's to act on. Otherwise it is put on the whole of the selected
   * text boxes, or taken off them if the first has it throughout, as one
   * step; and bold and italic become what new boxes start with.
   */
  toggleTextMark(mark: TextMark): void {
    if (!this.canToggleTextMark(mark)) return;
    if (this.#editing) return this.#editing.handle.format(mark);
    if (mark === 'sub' || mark === 'super') return;
    const on = !hasMark(this.textMarks, mark);
    if (mark === 'underline') this.#do(edit.restyleText(this.page, this.#selection, { underline: on }, this.#measureText));
    else this.setTextStyle({ [mark]: on });
  }

  /**
   * What the control for a web link on words shows: the link at the caret
   * of the box being typed in, or on the words selected in it, and what can
   * be done there. `null` with no box open: a link on words is given to
   * words, and only an open box has words selected. The object fresh from
   * the box at each change, so that a field is begun afresh for it.
   */
  get wordLink(): DraftLink | null {
    return this.#draftLink;
  }

  /**
   * Puts a web link on words of the box being typed in, from what was typed
   * for one. What can be an address is the model's to say (`linkFrom`), as
   * for an object's link, and which words it goes on is the box's.
   *
   * @returns why what was typed cannot be a web address, in words for the teacher, or `null` if it was taken
   */
  setWordLink(typed: string): string | null {
    if (!this.#editing) return null;
    const link = linkFrom(typed);
    if (!link.ok) return link.why;
    this.#editing.handle.link(link.address);
    return null;
  }

  /** Takes the web link off words of the box being typed in: the words selected, or the whole link its caret is in. */
  removeWordLink(): void {
    this.#editing?.handle.link(null);
  }

  /** Opens the web link the control for one on words shows, while the lesson is prepared: the Open button beside it. */
  openWordLink(): void {
    const address = this.#draftLink?.link?.address;
    if (address !== undefined) this.#open(address);
  }

  /** Gives the keyboard back to the box being typed in, after a field of its controls had it. */
  returnToText(): void {
    this.#editing?.handle.resume();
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

  /** The first selected shape or polygon that has a fill. A line has none. */
  get #firstFilled(): LessonObject | undefined {
    return this.selectedPainted.find((object) => !(isShapeObject(object) && object.shape === 'line'));
  }

  /**
   * The fill to show as chosen, with `null` for none, or `undefined` when
   * there is nothing that choosing one would fill. It is that of the first
   * thing selected that has one. With none selected it is the next one's, if
   * that has one: a line still selected says nothing of the shape to come.
   */
  get fillShown(): Paint['fill'] | undefined {
    const filled = this.#firstFilled;
    if (filled) return paintOf(filled)?.fill;
    return this.#tool === 'shape' && this.#shapeToDraw !== 'line' ? this.#paintDefaults.fill : undefined;
  }

  /** Sets the fill that `fillShown` is of. It also becomes what the next one drawn gets. With only lines selected they are left as they are: a step to undo that shows nothing would be a puzzle. */
  setFill(fill: Paint['fill']): void {
    if (this.#firstFilled) this.setPaint({ fill });
    else this.#paintDefaults = { ...this.#paintDefaults, fill };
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
   * Chooses what the Shape tool draws next. With the Select tool in hand a
   * kind of shape is also what the selected shapes become. With the Shape tool
   * it is not: what is selected is what was just drawn, and a kind chosen then
   * is for the next one. A polygon, of either sort, is only drawn: nothing becomes one.
   */
  setShapeToDraw(what: ShapeToDraw): void {
    this.#shapeToDraw = what;
    if (this.#tool === 'shape') return;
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
   * Shows words to the teacher, in the notice bar. Whatever the app or an add-on puts there of its own accord
   * is said here. The other words that reach it are the rule of saving's own, of a save that failed or is
   * taking long. Both kinds are that rule's to keep and to take away (`src/saving/rule.ts`, P6), and the bar
   * shows only what that rule says to show: a test holds that nothing else here sets it (`tests/unit/notices.test.ts`).
   *
   * @param of what the words say of where the lesson is kept, or of what Save will do with it, with the place
   *   they say it of as the session has it (`file`, `elsewhere`, or an add-on's place); or `NOT_OF_KEEPING`.
   *   Words that say something of it are taken away when that is so no longer.
   * @param by for words that are so only while whoever says them is there, as an add-on's that name its own
   *   menu: that one, which says `noLongerThere` of itself when it goes
   */
  showNotice(message: string, of: OfKeeping<object> | typeof NOT_OF_KEEPING, by?: object): void {
    this.#carryOut(this.#saving.on({ is: 'told', text: message, of: of as OfKeeping<Place> | typeof NOT_OF_KEEPING, by }));
  }

  /** Takes away what is showing if it was said to be so only while this one is there, but not that a save failed, of which only this one's advice goes: for an add-on as it is turned off. */
  noLongerThere(who: object): void {
    this.#carryOut(this.#saving.on({ is: 'sayer-gone', by: who }));
  }

  dismissNotice(): void {
    this.#carryOut(this.#saving.on({ is: 'dismissed' }));
  }

  #listen(): () => void {
    const doc = this.#doc;
    let point = doc.savePoint;
    return doc.subscribe(() => {
      // The rule of saving is told of a change to the lesson, since some of what the teacher is told is so only of the lesson as it stood.
      if (doc.savePoint !== point) this.#carryOut(this.#saving.on({ is: 'changed', at: doc.savePoint }));
      point = doc.savePoint;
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
