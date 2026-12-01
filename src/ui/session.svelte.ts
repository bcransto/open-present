import { isShapeObject, isTextObject } from '../format';
import type {
  AssetMap,
  LayerName,
  Lesson,
  LessonFile,
  LessonObject,
  Page,
  ShapeObject,
  TextObject,
} from '../format';
import {
  CommandError,
  DEFAULT_PEN,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_TEXT_STYLE,
  LessonDocument,
  addPage,
  afterTap,
  alignMoves,
  batch,
  blankLesson,
  blankPage,
  clearClassInk,
  distributeMoves,
  hasAction,
  isShown,
  movePatch,
  removeObjects,
  restack,
  shapeStyleOf,
  shiftInStack,
  textStyleOf,
  updateObject,
  withTapTarget,
} from '../model';
import type {
  Alignment,
  Axis,
  Bounds,
  Command,
  DocumentOptions,
  IdPrefix,
  Measured,
  Move,
  ObjectPatch,
  Orientation,
  PenStyle,
  ShapeStyle,
  Shown,
  StackPatch,
  StackShift,
  TextStyle,
} from '../model';
import { titleFromFileName } from '../model';
import { TOOLS_IN } from '../tools/types';
import type { EditingHandle, Mode, ToolId, Workspace } from '../tools/types';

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
  #pageIndex = $state(0);
  #notice = $state<string | null>(null);
  /** The file on disk the lesson is saved as, once it has been saved or opened. */
  #file = $state.raw<FileSystemFileHandle | null>(null);
  #stopListening: () => void;

  #mode = $state<Mode>('prep');
  /**
   * What taps have shown and hidden while teaching. It lasts for the teaching
   * session and is never saved: the lesson keeps only how each object starts.
   */
  #shown = $state.raw<Shown>(new Map());
  /** An object to point out on the page, such as a tap target hovered in the controls. */
  #highlightId = $state<string | null>(null);
  #tool = $state<ToolId>('select');
  #pen = $state.raw<PenStyle>({ ...DEFAULT_PEN });
  #selection = $state.raw<readonly string[]>([]);
  #editing = $state.raw<{ handle: EditingHandle; objectId: string | null } | null>(null);
  /** The formatting of the box being typed in, which is not in the lesson yet. */
  #draftStyle = $state.raw<TextStyle | null>(null);
  /** The formatting the next new text box starts with. */
  #textDefaults = $state.raw<TextStyle>({ ...DEFAULT_TEXT_STYLE });
  /** The kind and look of the next shape drawn. */
  #shapeDefaults = $state.raw<ShapeStyle>({ ...DEFAULT_SHAPE_STYLE });
  /** Measures an object on the page. The page view provides it, since only it knows how tall text is. */
  #measure: (id: string) => Bounds | null = () => null;

  constructor() {
    this.#stopListening = this.#listen();
  }

  // ---- The lesson ----

  /**
   * Replaces the lesson in the window with another.
   *
   * @param source where it came from: the file it is saved as, if any, and the
   *   page to start on, which is the first unless a session is being restored
   */
  open(
    file: LessonFile,
    source: DocumentOptions & { handle?: FileSystemFileHandle | null; pageIndex?: number; mode?: Mode } = {},
  ): void {
    this.finishEditing();
    if (source.mode) this.setMode(source.mode);
    this.#stopListening();
    this.#doc = new LessonDocument(file, source);
    this.#shown = new Map();
    this.#highlightId = null;
    this.#file = source.handle ?? null;
    this.#pageIndex = Math.min(Math.max(0, source.pageIndex ?? 0), file.lesson.pages.length - 1);
    this.#selection = [];
    this.#notice = null;
    this.#revision++;
    this.#stopListening = this.#listen();
  }

  /** The file the lesson is saved as, or `null` if it has never been saved. */
  get file(): FileSystemFileHandle | null {
    return this.#file;
  }

  /** The lesson's name: its file's name without the extension, or its title if it has no file yet. */
  get name(): string {
    return this.#file ? titleFromFileName(this.#file.name) : this.lesson.title;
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

  /** Sets the lesson's title, as part of saving it under a name. */
  retitle(title: string): void {
    this.#doc.retitle(title);
  }

  /** Records that the lesson has just been written to this file. */
  markSaved(handle: FileSystemFileHandle): void {
    this.#file = handle;
    this.#doc.markSaved();
  }

  /** Read this in an effect to run it again whenever the lesson changes. */
  get revision(): number {
    return this.#revision;
  }

  get lesson(): Lesson {
    void this.#revision;
    return this.#doc.lesson;
  }

  /** The lesson's assets: the PDFs behind its pages. */
  get assets(): AssetMap {
    return this.#doc.assets;
  }

  run(command: Command): void {
    if (this.#doc.readOnly) {
      this.#notice = 'This lesson was saved by a newer version of OpenPresent. It is open read-only.';
      return;
    }
    try {
      this.#doc.execute(command);
    } catch (error) {
      // The lesson refused the change and is as it was, for example a
      // rectangle given a negative width. Say why, and carry on.
      if (!(error instanceof CommandError)) throw error;
      this.#notice = error.message;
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
    return this.#pageIndex;
  }

  /** The page in view. */
  get page(): Page {
    const page = this.lesson.pages[this.#pageIndex];
    if (!page) throw new Error(`There is no page at position ${this.#pageIndex}.`);
    return page;
  }

  get hasPrevious(): boolean {
    return this.#pageIndex > 0;
  }

  get hasNext(): boolean {
    return this.#pageIndex < this.pageCount - 1;
  }

  previous(): void {
    if (this.hasPrevious) this.#turnTo(this.#pageIndex - 1);
  }

  next(): void {
    if (this.hasNext) this.#turnTo(this.#pageIndex + 1);
  }

  /** Adds an empty Letter page after the one in view and turns to it. */
  addBlankPage(orientation: Orientation): void {
    this.finishEditing();
    const index = this.#pageIndex + 1;
    this.run(addPage(blankPage(this.#doc.newId('p'), orientation), index));
    if (!this.#doc.readOnly) this.#turnTo(index);
  }

  #turnTo(index: number): void {
    this.finishEditing();
    this.#selection = [];
    this.#pageIndex = index;
  }

  // ---- Preparing and teaching ----

  get mode(): Mode {
    return this.#mode;
  }

  /**
   * Switches between preparing a lesson and teaching it. Going to teach
   * finishes any typing, lets go of the selection, and leaves a tool that
   * works while teaching.
   */
  setMode(mode: Mode): void {
    if (mode === this.#mode) return;
    this.finishEditing();
    this.#selection = [];
    this.#highlightId = null;
    // Each time teaching starts, everything is as the lesson says it starts.
    this.#shown = new Map();
    this.#mode = mode;
    if (!TOOLS_IN[mode].includes(this.#tool)) this.#tool = 'select';
  }

  // ---- Tap actions ----

  /**
   * Ids of the objects on the page in view that are not showing right now.
   * Only while teaching: while preparing, everything shows, hidden objects faintly.
   */
  get hiddenNow(): ReadonlySet<string> {
    void this.#revision;
    if (this.#mode !== 'teach') return new Set();
    const shown = this.#shown;
    return new Set(this.page.objects.filter((object) => !isShown(shown, object)).map((object) => object.id));
  }

  canTap(objectId: string): boolean {
    const object = this.page.objects.find((candidate) => candidate.id === objectId);
    return this.#mode === 'teach' && object !== undefined && hasAction(object);
  }

  tap(objectId: string): void {
    const object = this.page.objects.find((candidate) => candidate.id === objectId);
    if (this.#mode === 'teach' && object) this.#shown = afterTap(this.#shown, this.lesson, object);
  }

  /** Adds an object to the ones the selected object shows or hides when tapped, or takes it out. */
  setTapTarget(targetId: string, included: boolean): void {
    const object = this.onlySelected;
    if (object) this.changeSelected({ onTap: withTapTarget(object, targetId, included) }, 'Change Action');
  }

  get highlightId(): string | null {
    return this.#highlightId;
  }

  /** Points an object out on the page, or stops when given `null`. */
  highlight(id: string | null): void {
    this.#highlightId = id;
  }

  /** The colour and width the pen draws with, in both modes. */
  get pen(): PenStyle {
    return this.#pen;
  }

  setPen(change: Partial<PenStyle>): void {
    this.#pen = { ...this.#pen, ...change };
  }

  // ---- Tools and selection ----

  get tool(): ToolId {
    return this.#tool;
  }

  setTool(tool: ToolId): void {
    // Text and Shape are for building a lesson. While teaching, their keys do nothing.
    if (!TOOLS_IN[this.#mode].includes(tool)) return;
    this.finishEditing();
    // The Text and Shape tools make new objects, and their controls set what
    // the next one gets. Nothing stays selected, or those controls would
    // restyle an object made earlier instead.
    if (tool !== 'select') this.#selection = [];
    this.#tool = tool;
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
   * @param add true to add the object to the selection, or take it out, instead of replacing it
   */
  selectRow(id: string, add: boolean): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#tool = 'select';
    if (!add) this.#selection = [id];
    else if (this.#selection.includes(id)) this.#selection = this.#selection.filter((other) => other !== id);
    else this.#selection = [...this.#selection, id];
  }

  /** Selects every object on the page in view. */
  selectAll(): void {
    if (this.#mode === 'teach') return;
    this.finishEditing();
    this.#tool = 'select';
    this.#selection = this.page.objects.map((object) => object.id);
  }

  /** The selected objects, in the order they sit on the page. */
  get selectedObjects(): LessonObject[] {
    const selected = new Set(this.#selection);
    return this.page.objects.filter((object) => selected.has(object.id));
  }

  /** Removes the selected objects. Does nothing while a text box is being typed in. */
  deleteSelection(): void {
    if (this.#editing) return;
    const ids = this.selectedObjects.map((object) => object.id);
    if (ids.length === 0) return;
    this.run(removeObjects(this.page.id, ids, 'Delete'));
    this.#selection = [];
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

  /** Tells the session how to measure an object on the page. Called by the page area once it exists. */
  setMeasurer(measure: (id: string) => Bounds | null): void {
    this.#measure = measure;
  }

  /** The selected object, when exactly one is selected. */
  get onlySelected(): LessonObject | null {
    const selected = this.selectedObjects;
    return selected.length === 1 ? selected[0]! : null;
  }

  /** Changes fields of the selected object, when exactly one is selected. */
  changeSelected(patch: ObjectPatch, label: string): void {
    const object = this.onlySelected;
    if (object) this.run(updateObject(this.page.id, object.id, patch, label));
  }

  /** Sets whether an object is hidden when the lesson starts. */
  setStartsHidden(id: string, hidden: boolean): void {
    // Absent means shown, so a shown object carries no field at all.
    this.run(updateObject(this.page.id, id, { hidden: hidden ? true : undefined }, hidden ? 'Hide at Start' : 'Show at Start'));
  }

  /** The layer the whole selection is in, or `null` if it is spread over several. */
  get selectionLayer(): LayerName | null {
    const layers = new Set(this.selectedObjects.map((object) => object.layer));
    const [only] = layers;
    return layers.size === 1 && only ? only : null;
  }

  /** Moves objects to a place in a layer, as dropping their rows in the layers panel does. */
  restack(ids: readonly string[], layer: LayerName, index: number): void {
    this.#applyStack(restack(this.page.objects, ids, layer, index), 'Reorder');
  }

  /** Moves the selection to the top of another layer. */
  moveSelectionToLayer(layer: LayerName): void {
    this.#applyStack(restack(this.page.objects, this.#selection, layer, 0), 'Change Layer');
  }

  /** Moves the selection up or down within its layer. */
  shiftSelection(shift: StackShift): void {
    this.#applyStack(shiftInStack(this.page.objects, this.#selection, shift), 'Reorder');
  }

  /** Lines the selected objects up with each other. */
  alignSelection(how: Alignment): void {
    this.#applyMoves(alignMoves(this.#measuredSelection(), how), 'Align');
  }

  /** Spaces the selected objects out evenly. */
  distributeSelection(axis: Axis): void {
    this.#applyMoves(distributeMoves(this.#measuredSelection(), axis), 'Distribute');
  }

  /** Removes the class ink from the page in view. */
  clearClassInk(): void {
    if (this.page.classInk.length > 0) this.run(clearClassInk(this.page.id));
  }

  /** The selected objects that are drawn on the page, with the space each takes up. */
  #measuredSelection(): Measured[] {
    const measured: Measured[] = [];
    for (const object of this.selectedObjects) {
      const bounds = this.#measure(object.id);
      if (bounds) measured.push({ id: object.id, bounds });
    }
    return measured;
  }

  #applyStack(patches: readonly StackPatch[], label: string): void {
    const pageId = this.page.id;
    this.#runAll(
      patches.map(({ id, layer, z }) => updateObject(pageId, id, { layer, z }, label)),
      label,
    );
  }

  #applyMoves(moves: readonly Move[], label: string): void {
    const page = this.page;
    const commands: Command[] = [];
    for (const { id, dx, dy } of moves) {
      const object = page.objects.find((candidate) => candidate.id === id);
      // The new place is rounded to a hundredth of a point, so measuring noise
      // does not end up in the file.
      const patch = object && movePatch(object, dx, dy);
      if (patch) commands.push(updateObject(page.id, id, patch, label));
    }
    this.#runAll(commands, label);
  }

  /** Runs commands as one step that can be undone. */
  #runAll(commands: readonly Command[], label: string): void {
    const [only] = commands;
    if (commands.length === 1 && only) this.run(only);
    else if (commands.length > 1) this.run(batch(label, commands));
  }

  // ---- Text ----

  get isEditing(): boolean {
    return this.#editing !== null;
  }

  /** The saved box being edited, if the edit is not of a new box. */
  get editingObjectId(): string | null {
    return this.#editing?.objectId ?? null;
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

    const pageId = this.page.id;
    const differs = (object: TextObject): boolean =>
      Object.entries(change).some(([key, value]) => object[key as keyof TextStyle] !== value);
    const commands = this.#selectedText
      .filter(differs)
      .map((object) => updateObject(pageId, object.id, change, 'Change Text'));
    const [only] = commands;
    if (commands.length === 1 && only) this.run(only);
    else if (commands.length > 1) this.run(batch('Change Text', commands));
  }

  get #selectedText(): TextObject[] {
    return this.selectedObjects.filter(isTextObject);
  }

  // ---- Shapes ----

  /** True when the shape controls have something to act on. */
  get showsShapeControls(): boolean {
    return this.#tool === 'shape' || this.selectedShapes.length > 0;
  }

  get selectedShapes(): ShapeObject[] {
    return this.selectedObjects.filter(isShapeObject);
  }

  get shapeStyle(): ShapeStyle {
    const [first] = this.selectedShapes;
    return first ? shapeStyleOf(first) : this.#shapeDefaults;
  }

  /** Changes the kind or look of the selected shapes. It also becomes what the next new shape gets. */
  setShapeStyle(change: Partial<ShapeStyle>): void {
    this.#shapeDefaults = { ...this.#shapeDefaults, ...change };
    this.#changeShapes(change, 'Change Shape');
  }

  /** The selected shape's label, or an empty string. */
  get shapeLabel(): string {
    return this.selectedShapes[0]?.label ?? '';
  }

  /** Sets the label of the selected shapes. An empty label removes it. */
  setShapeLabel(label: string): void {
    this.#changeShapes({ label: label === '' ? undefined : label }, 'Change Label');
  }

  #changeShapes(change: Partial<ShapeStyle> & { label?: string | undefined }, name: string): void {
    const pageId = this.page.id;
    const differs = (shape: ShapeObject): boolean =>
      Object.entries(change).some(([key, value]) => shape[key as keyof ShapeObject] !== value);
    const commands = this.selectedShapes
      .filter(differs)
      .map((shape) => updateObject(pageId, shape.id, change, name));
    const [only] = commands;
    if (commands.length === 1 && only) this.run(only);
    else if (commands.length > 1) this.run(batch(name, commands));
  }

  // ---- Notices ----

  /** Something the teacher needs to be told, such as a file that would not open. */
  get notice(): string | null {
    return this.#notice;
  }

  showNotice(message: string): void {
    this.#notice = message;
  }

  dismissNotice(): void {
    this.#notice = null;
  }

  #listen(): () => void {
    const doc = this.#doc;
    return doc.subscribe(() => {
      // An undo can remove the page in view, or objects that were selected.
      this.#pageIndex = Math.min(this.#pageIndex, doc.lesson.pages.length - 1);
      const page = doc.lesson.pages[this.#pageIndex];
      const onPage = new Set(page?.objects.map((object) => object.id));
      if (this.#selection.some((id) => !onPage.has(id))) {
        this.#selection = this.#selection.filter((id) => onPage.has(id));
      }
      this.#revision++;
    });
  }
}
