import type { Lesson, Page } from '../format';
import { LessonDocument, addPage, blankLesson, blankPage } from '../model';
import type { Orientation } from '../model';

/**
 * What the window is showing: the open lesson and which page is in view.
 * This is the bridge between the plain-data model and Svelte: anything read
 * through it updates when the lesson changes.
 */
export class Session {
  readonly #doc: LessonDocument;
  /** Goes up on every change to the lesson, which is plain data Svelte cannot watch. */
  #revision = $state(0);
  #pageIndex = $state(0);

  constructor(doc: LessonDocument = new LessonDocument(blankLesson())) {
    this.#doc = doc;
    doc.subscribe(() => {
      // An undo can remove the page in view.
      this.#pageIndex = Math.min(this.#pageIndex, doc.lesson.pages.length - 1);
      this.#revision++;
    });
  }

  /** Read this in an effect to run it again whenever the lesson changes. */
  get revision(): number {
    return this.#revision;
  }

  get lesson(): Lesson {
    void this.#revision;
    return this.#doc.lesson;
  }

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
    if (this.hasPrevious) this.#pageIndex--;
  }

  next(): void {
    if (this.hasNext) this.#pageIndex++;
  }

  /** Adds an empty Letter page after the one in view and turns to it. */
  addBlankPage(orientation: Orientation): void {
    const index = this.#pageIndex + 1;
    this.#doc.execute(addPage(blankPage(this.#doc.newId('p'), orientation), index));
    this.#pageIndex = index;
  }
}
