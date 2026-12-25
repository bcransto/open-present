import { play } from './world';
import type { Step } from './world';

/**
 * Runs made at random for a world to play, and the cutting down of one that goes wrong to the fewest steps
 * that still do, so that what is printed is a case a person can read.
 */

/** Numbers that are the same every time the tests run. */
function numbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function aStep(random: () => number): Step {
  const pick = random() * 100;
  const which = Math.floor(random() * 4);
  if (pick < 20) return { a: 'save' };
  if (pick < 29) return { a: 'save-as' };
  if (pick < 33) return { a: 'save-new' };
  if (pick < 46) return { a: 'choose', which, place: random() < 0.12 ? 'closed' : random() < 0.05 ? 'cannot' : random() < 0.25 ? 'new' : Math.floor(random() * 2) };
  if (pick < 48) return { a: 'choose-again', which, place: Math.floor(random() * 2) };
  if (pick < 69) return { a: 'end', which, worked: random() < 0.8 };
  if (pick < 71) return { a: 'say', how: random() < 0.4 ? 'passing' : random() < 0.6 ? 'until-saved' : 'plain' };
  if (pick < 82) return { a: 'edit' };
  if (pick < 85) return { a: 'undo' };
  if (pick < 91) return { a: 'open', kept: random() < 0.3 ? null : Math.floor(random() * 3), saved: random() < 0.7 };
  if (pick < 94) return { a: 'let-go' };
  if (pick < 96) return { a: 'take-up' };
  if (pick < 97) return { a: 'dismiss' };
  if (pick < 98) return { a: 'wait' };
  return { a: 'reload', lands: random() < 0.5 };
}

/** The fewest of these steps that still go wrong, found by leaving out what can be left out. */
async function shortest(steps: Step[], goesWrong: (steps: Step[]) => Promise<boolean>): Promise<Step[]> {
  let kept = steps;
  for (let size = Math.ceil(kept.length / 2); size >= 1; size = Math.ceil(size / 2)) {
    for (let from = 0; from < kept.length; ) {
      const without = [...kept.slice(0, from), ...kept.slice(from + size)];
      if (without.length < kept.length && (await goesWrong(without))) kept = without;
      else from += size;
    }
    if (size === 1) break;
  }
  return kept;
}

const written = (steps: Step[]): string => steps.map((step) => JSON.stringify(step)).join('\n  ');

/**
 * The seeds this run of the tests plays from. They are new every time, so that the tests do not pass by the
 * luck of one seed: whatever some order of events breaks is found sooner or later, and is then a named case.
 * `SAVING_SEED` gives the one seed to play, to see a failure again. `SAVING_SEEDS` gives how many new seeds to
 * play, for a long search.
 */
export function seeds(): number[] {
  const { SAVING_SEED, SAVING_SEEDS } = process.env;
  if (SAVING_SEED) return [Number(SAVING_SEED)];
  return Array.from({ length: Number(SAVING_SEEDS ?? 1) }, () => Math.floor(Math.random() * 2 ** 32));
}

/**
 * Plays so many runs from each seed, and gives the first run that goes wrong, cut down, with what went wrong
 * in it and the seed that found it.
 */
export async function firstWrongOf(playedFrom: number[], runs: number, playing: (steps: Step[]) => Promise<string | null> = play, aStepOf: (random: () => number) => Step = aStep): Promise<string | null> {
  for (const seed of playedFrom) {
    const wrong = await firstWrong(runs, seed, playing, aStepOf);
    if (wrong !== null) return `${wrong}\n  found with SAVING_SEED=${seed}`;
  }
  return null;
}

async function firstWrong(runs: number, seed: number, playing: (steps: Step[]) => Promise<string | null>, aStepOf: (random: () => number) => Step): Promise<string | null> {
  const random = numbers(seed);
  for (let run = 0; run < runs; run++) {
    const steps = Array.from({ length: 8 + Math.floor(random() * 40) }, () => aStepOf(random));
    if ((await playing(steps)) === null) continue;
    const least = await shortest(steps, async (fewer) => (await playing(fewer)) !== null);
    return `${await playing(least)}\n  ${written(least)}`;
  }
  return null;
}
