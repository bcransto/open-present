import type { Lesson, Page, ShapeKind, TextObject } from '../format';
import {
  CommandError,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_TEXT_STYLE,
  boundsOf,
  edit,
  hugWidth,
  isBlank,
  objectName,
  tapTargets,
} from '../model';
import type { Alignment, Bounds, Command, LessonDocument, Orientation, ShapeBox, ShapeStyle, TextMeasurer, TextStyle } from '../model';

/**
 * Editing a lesson from a list of steps, with no window and no mouse.
 *
 * A step names one thing a person can do in the app and says what with. Each
 * is carried out by the same function the app's own tool or panel calls, in
 * `model/edit`, so a lesson built from steps is the lesson the app would have
 * built: the same objects, with the same ids, saved as the same file.
 *
 * Only the steps the command line tool needs so far are here. Each of the
 * rest of `model/edit` gets one the same way: a line in `Step`, and an entry
 * in `STEPS`, which does not compile without it.
 */
export type Step =
  /** Adds an empty Letter page after the last one, or after the page given. */
  | { do: 'addBlankPage'; orientation?: Orientation; after?: number }
  /** Types a text box with its top-left corner at a point. It hugs its words. */
  | { do: 'addText'; page?: number; at: [x: number, y: number]; words: string; style?: Partial<TextStyle> }
  /** Draws a shape. `box` is where it is and how big, as the file holds it. */
  | { do: 'addShape'; page?: number; box: ShapeBox; shape?: ShapeKind; style?: Partial<Omit<ShapeStyle, 'shape'>> }
  /** Sets the label of shapes. An empty label takes it off. */
  | { do: 'labelShapes'; page?: number; ids: string[]; label: string }
  /** Sets whether an object is hidden when the lesson starts. */
  | { do: 'setStartsHidden'; page?: number; id: string; hidden: boolean }
  /** Makes one object show or hide another when tapped, or stops it doing so. */
  | { do: 'setTapTarget'; page?: number; button: string; target: string; included?: boolean }
  /** Lines objects up with each other by an edge or by their centres. */
  | { do: 'alignObjects'; page?: number; ids: string[]; how: Alignment }
  /** Takes back the last step that changed the lesson. */
  | { do: 'undo' };

/** What a step did. */
export interface StepResult {
  step: Step['do'];
  /** The name of the change as the app's Undo button would show it, or `null` if there was nothing to do. */
  did: string | null;
  /** The id of the object or page the step made, if it made one. */
  id?: string;
}

/** What a step is run with: the open lesson, and a way to measure text. */
export interface StepContext {
  doc: LessonDocument;
  measureText: TextMeasurer;
}

type StepOf<K extends Step['do']> = Extract<Step, { do: K }>;

/** The page a step is about: the one it names, counting from 1, or the first. */
function pageFor(doc: LessonDocument, number = 1): Page {
  const page = doc.lesson.pages[number - 1];
  if (!page) throw new CommandError(`There is no page ${number}. The lesson has ${doc.lesson.pages.length}.`);
  return page;
}

function objectOn(page: Page, id: string): Page['objects'][number] {
  const object = page.objects.find((each) => each.id === id);
  if (!object) throw new CommandError(`There is no object "${id}" on this page.`);
  return object;
}

/** Runs a command, if there is one, and says what it was called. */
function carryOut(doc: LessonDocument, command: Command | null): string | null {
  if (!command) return null;
  doc.execute(command);
  return command.label;
}

/** One entry for each kind of step. A new kind does not compile until it has one. */
const STEPS: { [K in Step['do']]: (context: StepContext, step: StepOf<K>) => Omit<StepResult, 'step'> } = {
  addBlankPage({ doc }, step) {
    const id = doc.newId('p');
    const index = step.after ?? doc.lesson.pages.length;
    return { did: carryOut(doc, edit.addBlankPage(id, step.orientation ?? 'portrait', index)), id };
  },

  addText({ doc, measureText }, step) {
    // As when typing in the app: a box with nothing to see in it is not kept, and takes no id.
    if (isBlank(step.words)) return { did: null };
    const page = pageFor(doc, step.page);
    const style: TextStyle = { ...DEFAULT_TEXT_STYLE, ...step.style };
    const [x, y] = step.at;
    const id = doc.newId('o');
    // The box hugs its words, so it is as wide as they measure in this formatting.
    const typed: TextObject = { id, type: 'text', layer: 'middle', z: 0, x, y, width: 1, autoWidth: true, text: step.words, ...style };
    const width = hugWidth(measureText(typed, page.size[0]).width);
    return { did: carryOut(doc, edit.addText(page, id, { x, y }, step.words, style, width)), id };
  },

  addShape({ doc }, step) {
    const page = pageFor(doc, step.page);
    const style: ShapeStyle = { ...DEFAULT_SHAPE_STYLE, ...step.style, ...(step.shape ? { shape: step.shape } : {}) };
    const id = doc.newId('o');
    return { did: carryOut(doc, edit.addShape(page, id, style, step.box)), id };
  },

  labelShapes({ doc }, step) {
    return { did: carryOut(doc, edit.labelShapes(pageFor(doc, step.page), step.ids, step.label)) };
  },

  setStartsHidden({ doc }, step) {
    const page = pageFor(doc, step.page);
    objectOn(page, step.id);
    return { did: carryOut(doc, edit.setStartsHidden(page, step.id, step.hidden)) };
  },

  setTapTarget({ doc }, step) {
    const page = pageFor(doc, step.page);
    const button = objectOn(page, step.button);
    // The app only offers objects that are on the page. A step could name anything.
    objectOn(page, step.target);
    return { did: carryOut(doc, edit.setTapTarget(page, button, step.target, step.included ?? true)) };
  },

  alignObjects({ doc, measureText }, step) {
    return { did: carryOut(doc, edit.alignObjects(pageFor(doc, step.page), step.ids, step.how, measureText)) };
  },

  undo({ doc }) {
    const label = doc.undoLabel;
    return { did: doc.undo() ? `Undo ${label}` : null };
  },
};

/**
 * Runs steps in order on the open lesson, and says what each did.
 *
 * A step that cannot be done stops the run with an error that says which step
 * it was and why. The steps before it stay done.
 */
export function runSteps(context: StepContext, steps: readonly Step[]): StepResult[] {
  const results: StepResult[] = [];
  steps.forEach((step, index) => {
    const run = (STEPS as Record<string, ((context: StepContext, step: Step) => Omit<StepResult, 'step'>) | undefined>)[step.do];
    const where = `Step ${index + 1} (${String(step.do)})`;
    if (!run) throw new CommandError(`${where} is not a step this tool knows. It knows: ${Object.keys(STEPS).join(', ')}.`);
    try {
      results.push({ step: step.do, ...run(context, step) });
    } catch (error) {
      if (error instanceof CommandError) throw new CommandError(`${where} could not be done. ${error.message}`);
      throw error;
    }
  });
  return results;
}

/** What is in a lesson, set out for reading: every page, every object and the box it covers. */
export interface LessonDescription {
  title: string;
  formatVersion: number;
  pages: Array<{
    number: number;
    id: string;
    size: [width: number, height: number];
    hasBackground: boolean;
    classInkStrokes: number;
    objects: Array<{
      id: string;
      type: string;
      /** What the layers panel calls it. */
      name: string;
      layer: string;
      startsHidden: boolean;
      /** The ids of the objects it shows or hides when tapped. */
      showsOrHides: string[];
      /** The rectangle it covers, in points, or `null` for a kind from a newer version. */
      box: Bounds | null;
    }>;
  }>;
}

export function describeLesson(lesson: Lesson, measureText: TextMeasurer): LessonDescription {
  return {
    title: lesson.title,
    formatVersion: lesson.formatVersion,
    pages: lesson.pages.map((page, index) => ({
      number: index + 1,
      id: page.id,
      size: [page.size[0], page.size[1]],
      hasBackground: page.background !== null,
      classInkStrokes: page.classInk.length,
      objects: page.objects.map((object) => ({
        id: object.id,
        type: object.type,
        name: objectName(object),
        layer: object.layer,
        startsHidden: object.hidden === true,
        showsOrHides: [...tapTargets(object)],
        box: boundsOf(object, page, measureText),
      })),
    })),
  };
}
