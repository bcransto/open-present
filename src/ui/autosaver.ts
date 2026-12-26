import { parseLesson, serializeLesson } from '../format';
import { Autosave } from '../storage/autosave';
import type { WindowOpened } from '../storage/autosave';
import type { FilesOnThisMac } from '../storage/disk';
import type { KeptElsewhere } from './elsewhere';
import type { Session } from './session.svelte';

/** How long after the last change the lesson is stored, in milliseconds. */
const DELAY = 800;

/**
 * Keeps the browser's stored copy of this window's lesson up to date, and
 * brings it back when the window starts.
 */
export class Autosaver {
  readonly #session: Session;
  readonly #disk: FilesOnThisMac;
  #autosave: Autosave | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #writing: Promise<void> = Promise.resolve();

  /** @param disk this window's files on this Mac: the file a lesson comes back with is come by through it, as every file is */
  constructor(session: Session, disk: FilesOnThisMac) {
    this.#session = session;
    this.#disk = disk;
  }

  /**
   * Opens the store and, if this window has a lesson to bring back, opens it.
   * Nothing is stored before this has finished, so the blank lesson a window
   * starts with can never replace the one being restored.
   *
   * @param takesUp for a window with nothing stored of its own: which of the lessons that windows now gone left
   *   behind it may take up, asked of what each says of where it is kept, and of what kind of window this is.
   *   A window opened for a lesson of its own takes up only that lesson.
   */
  async start(takesUp: (kept: KeptElsewhere | null, window: WindowOpened) => boolean): Promise<void> {
    let autosave: Autosave;
    try {
      autosave = await Autosave.start((snapshot, window) => takesUp(snapshot.elsewhere ?? null, window));
    } catch (error) {
      // Without the browser's storage the app still works. It just cannot recover from a crash.
      console.warn('Autosave is off: the browser’s storage could not be used.', error);
      return;
    }

    const restored = autosave.restored;
    if (restored) {
      try {
        const { snapshot, assets } = restored;
        const opened = parseLesson(JSON.parse(snapshot.lessonJson));
        // What is stored is a handle of its own for the file, as each is that the browser gives.
        const handle = snapshot.handle && (await this.#disk.known(snapshot.handle));
        this.#session.open(
          { lesson: opened.lesson, assets },
          {
            handle,
            keptElsewhere: snapshot.elsewhere ?? null,
            leftByAnotherWindow: restored.leftByAnother,
            unsaved: snapshot.dirty,
            pageIndex: snapshot.pageIndex,
            mode: snapshot.teaching ? 'teach' : 'prep',
          },
        );
      } catch (error) {
        console.warn('The stored copy of the last lesson could not be read, so it was dropped.', error);
        await autosave.clear().catch(() => {});
      }
    }
    this.#autosave = autosave;
    // Catch anything that changed while the store was opening.
    this.schedule();
  }

  /** Call after anything about the lesson changes. The copy is stored once things go quiet. */
  schedule(): void {
    if (!this.#autosave) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), DELAY);
  }

  /** Stores the copy now, for when the window is about to go away. */
  flush(): Promise<void> {
    clearTimeout(this.#timer);
    const autosave = this.#autosave;
    if (!autosave) return Promise.resolve();
    // One write at a time, in order, so an older copy never lands on top of a newer one.
    this.#writing = this.#writing.then(() => this.#store(autosave)).catch((error: unknown) => {
      console.warn('The lesson could not be autosaved.', error);
    });
    return this.#writing;
  }

  /**
   * Stores the lesson as it stands and leaves that copy for a window opened plainly, for when a new lesson is
   * about to take the lesson's place here: `Autosave.leave`. What is stored after this is stored apart from it.
   */
  async leave(): Promise<void> {
    await this.flush();
    const autosave = this.#autosave;
    if (!autosave) return;
    this.#writing = this.#writing.then(() => autosave.leave()).catch((error: unknown) => {
      console.warn('The last lesson could not be left for another window.', error);
    });
    await this.#writing;
  }

  /**
   * Stores the copy now, and says whether it is there: for when the page is about to be
   * sent somewhere it will come back from, and the lesson must be here when it does.
   */
  async keep(): Promise<boolean> {
    clearTimeout(this.#timer);
    const autosave = this.#autosave;
    if (!autosave) return false;
    let kept = true;
    this.#writing = this.#writing.then(() => this.#store(autosave)).catch((error: unknown) => {
      kept = false;
      console.warn('The lesson could not be autosaved.', error);
    });
    await this.#writing;
    return kept;
  }

  async #store(autosave: Autosave): Promise<void> {
    const session = this.#session;
    // A blank lesson nobody has touched is not worth bringing back, and a
    // read-only one cannot be written in this version's format.
    const nothingToKeep = session.readOnly || (!session.isDirty && session.file === null);
    if (nothingToKeep) {
      await autosave.clear();
      return;
    }
    await autosave.save(
      {
        lessonJson: serializeLesson(session.lesson),
        fileName: session.file?.name ?? null,
        handle: session.file,
        elsewhere: session.keptElsewhere,
        dirty: session.isDirty,
        pageIndex: session.pageIndex,
        teaching: session.mode === 'teach',
      },
      session.assets,
    );
  }
}
