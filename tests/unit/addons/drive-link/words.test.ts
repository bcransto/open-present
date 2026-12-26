import { describe, expect, it } from 'vitest';
import { WORDS } from '../../../../src/addons/drive-link/telling';
import type { Told } from '../../../../src/addons/drive-link/telling';
import type { OfKeeping } from '../../../../src/saving/rule';
import type { Elsewhere } from '../../../../src/ui/elsewhere';
import { firstWrongOf, seeds } from '../../saving/runs';
import { play, ruled } from '../../saving/world';
import type { Place, Sentences } from '../../saving/world';

/**
 * What the add-on tells the teacher of where a lesson is kept, or of what Save will do with it (`WORDS`),
 * played in the world the rule of saving is played in (`../../saving/world.ts`). Each sentence is said there
 * with what the add-on says it is of, at a moment when it is so, and whatever a teacher and the places can do
 * then follows. The world judges it by what such a sentence SAYS, which it knows for itself, against what was
 * pressed and written. So a sentence that the add-on says is of something other than it says is left showing
 * when it is not so, or taken away when it is, and is found out.
 */

/** A place of the world's, as the add-on's words are given one: only its name is read. */
const elsewhere = (place: Place): Elsewhere => ({ name: typeof place === 'string' ? place : place.as }) as Elsewhere;

/** The add-on's words of a place, with what they are said to be of, as the world's window is told them: of the world's own place. */
const of = (place: Place, words: (place: Elsewhere) => Told) => {
  const given = elsewhere(place);
  const told = words(given);
  return { text: told.text, of: Object.fromEntries(Object.entries(told.of).map(([what, where]) => [what, where === given ? place : where])) as OfKeeping<Place> };
};

/** Every sentence there is, by which thing it says: two ways through them, so that each is played. */
const WAYS: Array<{ [How in keyof Sentences]: keyof typeof WORDS }> = [
  { 'saved-here': 'saved', 'until-saved': 'savedAsSent', 'kept-nowhere': 'keptNoLonger', 'not-kept': 'madeNotKept', 'not-saved-here': 'leftByAnotherWindow' },
  { 'saved-here': 'saved', 'until-saved': 'savedAsSent', 'kept-nowhere': 'notOpenedOverKeptNowhere', 'not-kept': 'madeNotKept', 'not-saved-here': 'notSignedInSoNotSaved' },
];

const said = (way: (typeof WAYS)[number], words: typeof WORDS = WORDS): Sentences => {
  const each = {
    saved: (_lesson: string, place: Place) => of(place, (given) => words.saved(given)),
    savedAsSent: (_lesson: string, place: Place) => of(place, (given) => words.savedAsSent(given)),
    keptNoLonger: (lesson: string) => words.keptNoLonger(lesson) as { text: string; of: OfKeeping<Place> },
    // With its folder's name, and without, as when Drive chose the folder.
    madeNotKept: (lesson: string, place: Place) => of(place, (given) => words.madeNotKept(given, lesson.length % 2 ? 'Lessons' : undefined)),
    notOpenedOverKeptNowhere: () => words.notOpenedOverKeptNowhere('Cells.op') as { text: string; of: OfKeeping<Place> },
    leftByAnotherWindow: (_lesson: string, place: Place) => of(place, (given) => words.leftByAnotherWindow(given)),
    notSignedInSoNotSaved: (_lesson: string, place: Place) => of(place, (given) => words.notSignedInSoNotSaved(given, 'access_denied')),
  } satisfies { [Each in keyof typeof WORDS]: Sentences[keyof Sentences] };
  return Object.fromEntries(Object.entries(way).map(([how, which]) => [how, each[which]])) as Sentences;
};

describe('what the Drive add-on says of where a lesson is kept', () => {
  const playedFrom = seeds();

  it('is every sentence that is played here: one added to the add-on’s words is played too', () => {
    expect([...new Set(WAYS.flatMap((way) => Object.values(way)))].sort()).toEqual(Object.keys(WORDS).sort());
  });

  for (const [n, way] of WAYS.entries()) {
    it(`is taken away when it is so no longer, and not before, through five thousand runs of whatever a teacher and the places can do (${Object.values(way).join(', ')}; way ${n + 1})`, async () => {
      expect(await firstWrongOf(playedFrom, 5000, (steps) => play(steps, ruled, said(way)))).toBeNull();
    }, 30_000 * playedFrom.length);
  }

  // The judging has teeth: these are the words as they were when they stayed on screen after a Save As to this Mac.
  it('is found out when a sentence is said to be of something other than it says: work another window left, said as if a save that left some of it unsaved would leave it so', async () => {
    const asItWas = { ...WORDS, leftByAnotherWindow: (place: Elsewhere): Told => ({ text: WORDS.leftByAnotherWindow(place).text, of: { changedSince: place } }) };
    expect(await firstWrongOf([1, 2, 3], 5000, (steps) => play(steps, ruled, said(WAYS[0]!, asItWas)))).toMatch(/^P6: .*with changes that were not saved, as another window left it/);
  }, 90_000);
});
