/**
 * The steps the server offers, checked before any is run, and the reference
 * of them that Claude reads: both made from the kinds of step `Step` sets
 * out (step-shapes.ts), so that neither can drift from the app's.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { UsageError } from '../cli/engine.ts';
import type { Step } from '../src/headless/steps';
import { misfit, wanted } from './shape.ts';
import type { Shape } from './shape.ts';
import type { StepKind } from './step-shapes.ts';

/**
 * The steps that need a file from this Mac: a picture to add, or the library
 * folder. There is no way yet for Claude to give the server a file, and the
 * server reads none of its own choosing, so these are not offered. Starting
 * from a PDF is not offered either, for the same reason: no tool takes one.
 */
const NEEDING_A_FILE: ReadonlyArray<Step['do']> = ['addPicture', 'saveToLibrary', 'placeFromLibrary'];

/** The steps offered, as the server checks them and as Claude is told of them. */
export interface OfferedSteps {
  /** The names of the steps that can be sent. */
  names: string[];
  /**
   * Checks a list of steps, and gives it back as steps the engine can be
   * asked to run. What is wrong is thrown as a `UsageError` that says which
   * step and why, before any step is run.
   */
  check(steps: readonly unknown[]): Step[];
  /** Every step offered, with what it does and the fields it takes. */
  reference: string;
}

/** The words of a refusal of a step, as the page words one it cannot do. */
const refusal = (number: number, name: string, why: string): UsageError => new UsageError(`Step ${number} (${name}) could not be done. ${why}`);

/** The notes on the fields inside a step that have words of their own, such as what `null` means for a fill. */
function fieldNotes(shape: Shape, where: string): string[] {
  const notes: string[] = [];
  for (const option of shape.anyOf ?? [shape]) {
    for (const [name, field] of Object.entries(option.properties ?? {})) {
      const inside = where === '' ? name : `${where}.${name}`;
      if (field.description) notes.push(`${inside}: ${field.description}`);
      notes.push(...fieldNotes(field.items ?? field, inside));
    }
  }
  return [...new Set(notes)];
}

/** A step's fields, as `wanted` writes a type, but without its `do`, which is said by the name before it. */
function fieldsOf(shape: Shape): string {
  const withoutDo = (option: Shape): Shape => {
    const { do: _named, ...properties } = option.properties ?? {};
    return { ...option, properties, required: option.required?.filter((name) => name !== 'do') };
  };
  return shape.anyOf ? shape.anyOf.map((option) => wanted(withoutDo(option))).join('\n    or ') : wanted(withoutDo(shape));
}

export function offeredSteps(kinds: readonly StepKind[]): OfferedSteps {
  for (const name of NEEDING_A_FILE) if (!kinds.some((kind) => kind.name === name)) throw new Error(`There is no step ${name} to hold back.`);
  const offered = kinds.filter((kind) => !NEEDING_A_FILE.includes(kind.name as Step['do']));
  const names = offered.map((kind) => kind.name);

  const check = (steps: readonly unknown[]): Step[] =>
    steps.map((step, index) => {
      const number = index + 1;
      if (typeof step !== 'object' || step === null || Array.isArray(step)) {
        throw new UsageError(`Step ${number} must be in braces, with "do" saying which step it is, not ${JSON.stringify(step)}.`);
      }
      const name = (step as { do?: unknown }).do;
      if (typeof name !== 'string') throw new UsageError(`Step ${number} must say which step it is, with "do".`);
      if (NEEDING_A_FILE.includes(name as Step['do'])) {
        throw refusal(number, name, 'It needs a file from this Mac, a picture or the library folder, and this server does not offer that yet.');
      }
      const kind = offered.find((each) => each.name === name);
      if (!kind) throw refusal(number, name, `There is no step "${name}". The steps are: ${names.join(', ')}.`);
      const wrong = misfit(kind.shape, step, '');
      if (wrong !== null) throw refusal(number, name, kind.shape.anyOf ? `It must be ${fieldsOf(kind.shape).replace(/\n {4}or /g, ' or ')}.` : wrong);
      return step as Step;
    });

  const sections: string[] = [];
  let group = '';
  for (const kind of offered) {
    if (kind.group !== group) {
      group = kind.group;
      sections.push(`\n## ${group}\n`);
    }
    const notes = fieldNotes(kind.shape, '').map((note) => `\n    ${note}`).join('');
    sections.push(`${kind.name} ${fieldsOf(kind.shape)}\n  ${kind.about}${notes}\n`);
  }
  const reference = `The steps that try_steps, change_lesson and create_lesson take, read from the app's own list of them when this server started. A step is {"do": "<name>", ...its fields}: a field written name? may be left out. Places and sizes are in points, from the page's top-left corner: a Letter page is 612 by 792.

Steps are run in order, each as the app does it, and the first that cannot be done stops the run with why: then nothing is saved. Objects are numbered as they are made, o1, o2 and so on, and strokes of class ink k1, k2. A step is about the first page unless it says "page", counting from 1. describe_lesson gives every object's id and the box it covers.

Not offered yet, as each needs a file from this Mac: ${NEEDING_A_FILE.join(', ')}, and starting from a PDF.
${sections.join('')}`;

  return { names, check, reference };
}
