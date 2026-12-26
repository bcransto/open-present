import { describe, expect, it } from 'vitest';
import { NOT_OF_KEEPING, Saving } from '../../../src/saving/rule';
import type { OfKeeping } from '../../../src/saving/rule';
import { firstWrongOf, seeds } from './runs';
import { SAID, play, ruled } from './world';
import type { Said, Step } from './world';

/**
 * The rule of saving, held to its contract (`src/saving/rule.ts`) in every order of events.
 *
 * Many thousands of runs are made at random: a teacher who presses Save, Save As and an add-on's Save to a
 * new place, chooses places or closes the question, types and undoes, puts other lessons in the window, and
 * reloads it; and writes that end, fail and are lost, in any order between. After every step the contract is
 * checked, against what the stand-in places were sent and what the teacher pressed (`world.ts`), not against
 * anything the rule holds.
 *
 * A run that fails is cut down to the fewest steps that still fail, and those are what is printed.
 */

describe('the rule of saving', () => {
  const playedFrom = seeds();
  it('keeps its contract through twenty thousand runs of whatever a teacher and the places can do, in any order, from a seed that is new each time', async () => {
    expect(await firstWrongOf(playedFrom, 20_000)).toBeNull();
  }, 30_000 * playedFrom.length);

  // The checking has teeth: with this, a notice that something is not saved yet would stay once it was, and agree with the window in that.
  it('is found broken by a window whose saves work and leave the lesson marked as changed', async () => {
    const forgetful: typeof ruled = (...given) => {
      const window = ruled(...given);
      let ended = false;
      const over = <Does extends (...args: never[]) => void>(does: Does, now: boolean) => ({ value: (...args: Parameters<Does>) => ((ended = now), does(...args)) });
      return Object.create(window, { end: over(window.end, true), open: over(window.open, false), saved: { value: (at: number) => !ended && window.saved(at) } }) as typeof window;
    };
    expect(await firstWrongOf([1, 2, 3], 1000, (steps) => play(steps, forgetful))).toMatch(/^P5: the lesson is marked as changed, and .* holds it as it now is/);
  });

  // Each is a run that once went wrong in the app, played here against the rule. They are also found by the random runs.
  const save: Step = { a: 'save' };
  const edit: Step = { a: 'edit' };
  const saveAs = (place: number): Step[] => [{ a: 'save-as' }, { a: 'choose', which: 0, place }];
  const ends: Step = { a: 'end', which: 0, worked: true };
  for (const [what, steps] of [
    ['Save, Save again while it is written, and then a new lesson: the save that waited is not made of the new lesson', [{ a: 'open', kept: 0, saved: true }, edit, save, edit, save, { a: 'open', kept: null, saved: false }, edit, ends]],
    ['Save As to a file while the lesson before is still being written to it: the new lesson is the later write', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'open', kept: null, saved: false }, edit, ...saveAs(0), ends, ends]],
    ['Save, Save, Save As elsewhere, Save As back: the lesson ends where the teacher last chose', [{ a: 'open', kept: 0, saved: true }, edit, save, edit, save, ...saveAs(1), ...saveAs(0), ends, ends, ends]],
    ['kept nowhere, Save As X, Save As X, Save As Y, Save As X: the lesson ends at X', [edit, ...saveAs(0), ...saveAs(0), ...saveAs(1), ...saveAs(0), ends, ends, ends]],
    ['Save As elsewhere that fails leaves the lesson where it was, and the Save that waited there is made', [{ a: 'open', kept: 0, saved: true }, edit, save, edit, save, ...saveAs(1), { a: 'end', which: 1, worked: false }, ends, ends]],
    ['Save twice on a new lesson that an add-on is keeping: one new place, and the second save goes into it', [edit, { a: 'save-new' }, { a: 'choose', which: 0, place: 'new' }, edit, save, save, ends, ends]],
    // Found by the random runs, in the rules as they were before this one. The first two could be reached by hand with a slow disk.
    ['a plain Save that ends after a Save As worked does not take the lesson back', [{ a: 'open', kept: 1, saved: true }, { a: 'save-as' }, { a: 'choose', which: 0, place: 0 }, save, ends, ends]],
    ['Save As back to the file the lesson was kept in, chosen once the first Save As has worked, is made', [{ a: 'open', kept: 1, saved: true }, ...saveAs(0), { a: 'save-as' }, ends, { a: 'choose', which: 0, place: 1 }, ends]],
    ['a file opened as a lesson while the lesson before is still being written to it is not marked as saved once that write lands', [...saveAs(1), { a: 'open', kept: 1, saved: true }, ends]],
    ['a notice that a save failed goes once a Save As pressed after it has worked', [{ a: 'open', kept: 1, saved: true }, edit, save, { a: 'end', which: 0, worked: false }, ...saveAs(0), ends]],
    ['Save on a lesson that is kept nowhere and on its way to a file goes into that file, and asks nothing', [edit, ...saveAs(0), edit, save, ends, ends]],
    // Found by the random runs, and so in the app until now.
    ['a save to an add-on’s place that lands while the add-on is off: taken up there again, the lesson is saved as that save left it, not as it was before', [{ a: 'open', kept: 2, saved: true }, edit, save, { a: 'undo' }, { a: 'let-go' }, ends, { a: 'take-up' }]],
    // Found by a review. A question of where to save that is never answered, or is closed, loses no other press.
    ['Save on a new lesson, and Save again while the first question of where to save has had no answer: it is asked again, and what is then chosen is made', [edit, save, save, { a: 'choose', which: 1, place: 0 }, ends]],
    ['two questions of where to save, answered the later first: both are made, and the lesson is kept where the later press chose', [edit, save, save, { a: 'choose', which: 1, place: 0 }, { a: 'choose', which: 0, place: 1 }, ends, ends]],
    ['Save As under way, Save As pressed again, Save, and that second Save window closed: the Save is made, into the file the lesson was on its way to', [edit, ...saveAs(0), { a: 'save-as' }, edit, save, { a: 'choose', which: 0, place: 'closed' }, ends, ends]],
    ['a question of where to save that is answered a second time is not a second save', [edit, ...saveAs(0), { a: 'choose-again', which: 0, place: 1 }, ends, { a: 'choose-again', which: 0, place: 1 }]],
    // What a window that is reloaded comes back with is what was stored, so what a save changes is stored as it is taken in.
    ['a lesson taken up again in a place that the lesson before it was written to meanwhile is not saved, and is not saved when the window is reloaded either', [{ a: 'open', kept: 2, saved: true }, edit, save, { a: 'open', kept: 2, saved: true }, { a: 'let-go' }, ends, { a: 'take-up' }, { a: 'reload', lands: false }]],
    // The owner's decision: a write to a file on this Mac has no time limit. The teacher is not left in silence by one that does not end.
    ['Save, Save, Save As elsewhere that works, Save As back, with the first write never ending: it is said to be taking long, the turn is held, and the word goes when it ends', [{ a: 'open', kept: 0, saved: true }, edit, save, edit, save, ...saveAs(1), { a: 'end', which: 1, worked: true }, ...saveAs(0), { a: 'wait' }, { a: 'wait' }, ends, ends]],
    ['a write said to be taking long, of a lesson that has since left the window, is said without what could be done with that lesson, and a notice that replaced it is left when the write ends', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'open', kept: 1, saved: true }, { a: 'wait' }, edit, save, { a: 'end', which: 1, worked: false }, ends]],
    // Found when the random runs were played from other seeds, and by a review in the app. Turning an add-on off is no choice of the teacher's, and undoes none.
    ['Save As to a file, and the add-on that kept the lesson turned off while the file is written: the lesson is kept in the file', [{ a: 'open', kept: 2, saved: true }, edit, ...saveAs(0), { a: 'let-go' }, ends]],
    ['Save to an add-on’s place, the add-on turned off, the save lands, and the change is undone: the lesson is kept nowhere, and is not marked as saved', [{ a: 'open', kept: 2, saved: true }, edit, save, { a: 'let-go' }, ends, { a: 'undo' }]],
    ['the same, and then the window reloaded and the add-on on again: the lesson is not marked as saved as it was before the save that landed', [{ a: 'open', kept: 2, saved: true }, edit, save, { a: 'let-go' }, ends, { a: 'undo' }, { a: 'reload', lands: true }, { a: 'take-up' }]],
    ['a save that failed, the add-on turned off, a Save As pressed before that then answered, and Save: the Save is made into the file, and the notice goes', [{ a: 'open', kept: 2, saved: true }, { a: 'save-as' }, save, { a: 'end', which: 0, worked: false }, { a: 'let-go' }, { a: 'choose', which: 0, place: 0 }, save, ends, ends]],
    // Found by a review, in the app.
    ['a Save window that could not be shown is said, and that is said no longer once a Save pressed after it has worked', [edit, save, { a: 'choose', which: 0, place: 'cannot' }, save, { a: 'choose', which: 0, place: 0 }, ends]],
    ['a write that is taking long does not take away a notice that a save to another file failed, and that notice is still there when the slow write ends', [{ a: 'open', kept: 0, saved: true }, edit, ...saveAs(1), save, { a: 'end', which: 0, worked: false }, { a: 'wait' }, ends]],
    ['a write that was taking long while a notice that a save failed was showing is said to be, once that notice is dismissed, and until it ends', [{ a: 'open', kept: 0, saved: true }, edit, ...saveAs(1), save, { a: 'end', which: 0, worked: false }, { a: 'wait' }, { a: 'dismiss' }, edit, ends]],
    ['and is said once a save pressed after the notice has worked; and not at all if it has ended by then', [{ a: 'open', kept: 0, saved: true }, edit, ...saveAs(1), save, { a: 'end', which: 0, worked: false }, { a: 'wait' }, ...saveAs(1), { a: 'end', which: 1, worked: true }, ends, save, { a: 'end', which: 0, worked: false }, { a: 'wait' }, ends, { a: 'dismiss' }]],
    ['and is said, without what could be done with its lesson, once another lesson is in the window', [{ a: 'open', kept: 0, saved: true }, edit, ...saveAs(1), save, { a: 'end', which: 0, worked: false }, { a: 'wait' }, { a: 'open', kept: null, saved: false }, ends]],
    // Faults that a review planted, which nothing found.
    ['words that are so until the next save to the place the lesson is kept in are left by a save to another place that works, and taken away by one to that place', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'say', how: 'until-saved' }, ...saveAs(1), { a: 'end', which: 1, worked: true }, ends]],
    // Found by reviews, in the app. Words on where the lesson is kept go when a save makes them not so, and not before, whenever that save was pressed.
    ['the add-on turned off while its save is under way: that it keeps the lesson no longer is still said once that save has landed, since the lesson is kept nowhere still', [{ a: 'open', kept: 2, saved: true }, edit, save, { a: 'let-go' }, { a: 'say', how: 'kept-nowhere' }, ends]],
    ['the add-on turned off while a Save As is being asked: that Save will ask where is said no longer once that Save As has worked, since Save then asks nothing', [{ a: 'open', kept: 2, saved: true }, { a: 'save-as' }, { a: 'let-go' }, { a: 'say', how: 'kept-nowhere' }, { a: 'choose', which: 0, place: 0 }, ends, save]],
    ['the add-on turned off and on again: that it keeps the lesson no longer is said no longer', [{ a: 'open', kept: 2, saved: true }, { a: 'let-go' }, { a: 'say', how: 'kept-nowhere' }, { a: 'take-up' }]],
    ['that the lesson is saved where it is kept is left by a Save there that works, and taken away by a Save As elsewhere that works, though it was pressed before', [{ a: 'open', kept: 2, saved: true }, { a: 'save-as' }, { a: 'say', how: 'saved-here' }, save, ends, { a: 'choose', which: 0, place: 0 }, ends]],
    ['that the lesson is saved where it is kept is taken away as that place is written with the lesson as it was before a change that has since been undone', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'undo' }, { a: 'say', how: 'saved-here' }, ends]],
    ['that the lesson is not kept in a file an add-on made of it is taken away once the add-on takes the lesson up in that file', [{ a: 'open', kept: 2, saved: true }, { a: 'let-go' }, { a: 'say', how: 'not-kept' }, { a: 'take-up' }]],
  ] as Array<[string, Step[]]>) {
    it(`keeps its contract through: ${what}`, async () => expect(await play(steps)).toBeNull());
  }

  // Notices that once stayed while untrue, by the owner's leave until it was decided what to show. Each now goes exactly
  // when it is so no longer, and the checker excuses nothing.
  for (const [what, steps] of [
    ['“What has changed since is not saved yet” goes once a Save As elsewhere has saved all of the lesson', [{ a: 'open', kept: 2, saved: true }, edit, { a: 'say', how: 'until-saved' }, ...saveAs(0), ends]],
    ['“What has changed since is not saved yet” goes when the change is undone, and is not said again when the lesson is changed again', [{ a: 'open', kept: 2, saved: true }, edit, { a: 'say', how: 'until-saved' }, { a: 'undo' }, edit]],
    ['“Save will ask where to keep this lesson” is not shown while a Save As is being written, when Save would go into that file and ask nothing; and if that write fails, that it failed is what is said', [{ a: 'open', kept: 2, saved: true }, ...saveAs(0), { a: 'let-go' }, { a: 'say', how: 'kept-nowhere' }, { a: 'end', which: 0, worked: false }]],
    ['that the lesson is kept nowhere goes as a Save As for it is given its file, and stays through a change to the lesson before that', [{ a: 'open', kept: 2, saved: true }, { a: 'let-go' }, { a: 'say', how: 'kept-nowhere' }, edit, { a: 'save-as' }, { a: 'choose', which: 0, place: 0 }, ends]],
    ['that the lesson is not kept in a file made of it stays through a change, and through a Save that works', [{ a: 'open', kept: 0, saved: true }, { a: 'say', how: 'not-kept' }, edit, save, ends]],
    ['a write said to be taking long, then other words, which are dismissed: it is said again, since it has not ended; and dismissed itself, it is not', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'wait' }, { a: 'say', how: 'plain' }, { a: 'dismiss' }, { a: 'dismiss' }, edit, ends]],
    ['two writes taking long: the later is told, and when it ends the earlier, which has not', [{ a: 'open', kept: 0, saved: true }, edit, save, { a: 'wait' }, ...saveAs(1), { a: 'wait' }, { a: 'end', which: 1, worked: true }, ends]],
  ] as Array<[string, Step[]]>) {
    it(`keeps its contract through: ${what}`, async () => expect(await play(steps)).toBeNull());
  }
});

describe('the seeds the runs are played from', () => {
  it('are one new seed with nothing asked, as many new ones as `SAVING_SEEDS` says, or the one `SAVING_SEED` gives', () => {
    expect(seeds({})).toHaveLength(1);
    expect(seeds({ SAVING_SEEDS: '7' })).toHaveLength(7);
    expect(seeds({ SAVING_SEED: '2754573825' })).toEqual([2754573825]);
    expect(seeds({ SAVING_SEED: '0' })).toEqual([0]);
  });

  // A search that plays nothing passes, and so does one that quietly plays another seed than was asked for.
  it('are refused, and nothing is played, when what is asked for is no count of seeds or no seed', () => {
    for (const SAVING_SEEDS of ['0', '-3', '1.5', 'many', '']) expect(() => seeds({ SAVING_SEEDS })).toThrow('SAVING_SEEDS');
    for (const SAVING_SEED of ['oops', '-1', '1.5', '4294967296', '']) expect(() => seeds({ SAVING_SEED })).toThrow('SAVING_SEED');
  });
});

describe('what the rule of saving says is to be done', () => {
  // Said exactly, for a few events, so that what each is answered with is read here and not only checked by the world.
  it('for Save on a lesson kept in a place: write it there, and when that has worked, the lesson is saved there as it stood', () => {
    const rule = new Saving<string, string, number>('Cells', 'A.op', 0, { at: 0 });
    expect(rule.on({ is: 'pressed', what: 'save', at: 4 })).toEqual([{ do: 'write', write: 1, place: 'A.op', lesson: 'Cells' }]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 5 })).toEqual([{ do: 'saved', place: 'A.op', at: 4 }, { do: 'store' }]);
  });

  it('for Save on a lesson kept nowhere: ask where; for the place chosen: write it there, and when that has worked, the lesson is kept there', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'ask', press: 1, how: 'anywhere' }]);
    expect(rule.on({ is: 'chosen', press: 1, place: 'A.op', at: 0 })).toEqual([{ do: 'write', write: 1, place: 'A.op', lesson: 'Cells' }]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);
    // And Save from then on goes there.
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'write', write: 2, place: 'A.op', lesson: 'Cells' }]);
  });

  it('for Save on a lesson kept nowhere, while a question of where to save has had no answer: ask again; and while a place that was chosen is being written: nothing, until that write has ended, and then one more write there', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'ask', press: 1, how: 'anywhere' }]);
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'ask', press: 2, how: 'anywhere' }]);
    expect(rule.on({ is: 'chosen', press: 2, place: 'A.op', at: 0 })).toEqual([{ do: 'write', write: 1, place: 'A.op', lesson: 'Cells' }]);
    expect(rule.on({ is: 'pressed', what: 'save', at: 1 })).toEqual([]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 1 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }, { do: 'write', write: 2, place: 'A.op', lesson: 'Cells' }]);
  });

  it('for a write that failed: say what happened and what can be done; and for a write to a new place that worked after a later choice did: nothing but to store the lesson', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    rule.on({ is: 'pressed', what: 'save-new', at: 0 });
    rule.on({ is: 'chosen', press: 1, place: 'new', at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'chosen', press: 2, place: 'A.op', at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'chosen', press: 3, place: 'B.op', at: 0 });
    expect(rule.on({ is: 'ended', write: 3, how: { worked: false, message: '“B.op” could not be saved.', advice: 'Use Save As.' }, at: 0 })).toEqual([{ do: 'notice', text: '“B.op” could not be saved. Use Save As.' }]);
    expect(rule.on({ is: 'ended', write: 2, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);
    // Made, and the lesson is not kept there: the later choice stands.
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true, as: 'Drive:7' }, at: 0 })).toEqual([{ do: 'store' }]);
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'write', write: 4, place: 'A.op', lesson: 'Cells' }]);
  });

  it('for a write that is taking long: say so, with what can be done meanwhile; and when it ends, say so no longer, before anything else', () => {
    const rule = new Saving<string, string, number>('Cells', 'A.op', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    expect(rule.on({ is: 'slow', write: 1, message: 'It is taking long.', advice: 'Use Save As.' })).toEqual([{ do: 'notice', text: 'It is taking long. Use Save As.' }]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'notice', text: null }, { do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);
    // Of a write that is not under way, nothing.
    expect(rule.on({ is: 'slow', write: 1, message: 'It is taking long.' })).toEqual([]);
  });

  it('for a write that is taking long while a notice that a save failed is showing: nothing; and once that notice has gone, if the write has not ended: say so then', () => {
    const rule = new Saving<string, string, number>('Cells', 'A.op', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'chosen', press: 2, place: 'B.op', at: 0 });
    rule.on({ is: 'ended', write: 2, how: { worked: false, message: '“B.op” could not be saved.' }, at: 0 });
    expect(rule.on({ is: 'slow', write: 1, message: 'It is taking long.', advice: 'Use Save As.' })).toEqual([]);
    expect(rule.on({ is: 'dismissed' })).toEqual([{ do: 'notice', text: 'It is taking long. Use Save As.' }]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'notice', text: null }, { do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);

    // A write that has ended by the time the notice goes is not said to be taking long.
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'chosen', press: 4, place: 'B.op', at: 0 });
    rule.on({ is: 'ended', write: 4, how: { worked: false, message: '“B.op” could not be saved.' }, at: 0 });
    rule.on({ is: 'slow', write: 3, message: 'It is taking long.' });
    rule.on({ is: 'ended', write: 3, how: { worked: true }, at: 0 });
    expect(rule.on({ is: 'dismissed' })).toEqual([{ do: 'notice', text: null }]);
  });

  const gone = { do: 'notice', text: null };
  /** One of the world's sentences on where the lesson is kept, said of a place, as the rule is told of it. */
  const told = (how: Said, place: string): { is: 'told'; text: string; of: OfKeeping<string> } => ({ is: 'told', ...(SAID[how]('Cells', place) as { text: string; of: OfKeeping<string> }) });

  it('for words that the lesson is saved in a place: show them; take them away when a change leaves it other than the place holds; do not say them again when that is undone; leave them when a save there works, of the lesson as it stands; and said when they are not so, do not show them', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    const saved = told('saved-here', 'Drive:1');
    expect(rule.on(saved)).toEqual([{ do: 'notice', text: 'This lesson is saved in “Drive:1”.' }]);
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([gone]);
    expect(rule.on({ is: 'changed', at: 0 })).toEqual([]);
    rule.on(saved);
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'Drive:1', at: 0 }, { do: 'store' }]);
    // Other words are left by a change, and are not given up for words that are not so.
    rule.on({ is: 'told', text: 'What is on the clipboard cannot be pasted.', of: NOT_OF_KEEPING });
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([]);
    expect(rule.on(saved)).toEqual([]);
    expect(rule.on({ is: 'dismissed' })).toEqual([gone]);
  });

  it('for words that the lesson is saved in a place: take them away when a Save As elsewhere works, though it was pressed before they were said; and when that place is written with the lesson as it no longer stands', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on(told('saved-here', 'Drive:1'));
    rule.on({ is: 'chosen', press: 1, place: 'A.op', at: 0 });
    // The lesson is “A” now, kept on this Mac: that it is saved in “Drive:1” is not said of it.
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }, gone]);

    // A save begun at one point lands when the lesson has been taken back to another, which it was saved at before.
    const back = new Saving<string, string, number>('Cells', 'Drive:1', 1, { at: 1 });
    back.on({ is: 'changed', at: 2 });
    back.on({ is: 'pressed', what: 'save', at: 2 });
    back.on({ is: 'changed', at: 1 });
    back.on(told('saved-here', 'Drive:1'));
    expect(back.on({ is: 'ended', write: 1, how: { worked: true }, at: 1 })).toEqual([{ do: 'saved', place: 'Drive:1', at: 2 }, { do: 'store' }, gone]);
  });

  it('for words that the lesson is kept nowhere and Save will ask where: leave them at a change, and when a save pressed before lands in the place that kept it; take them away as the lesson is on its way to a place, since Save would then go there; and do not say them again if that save fails', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'let-go', place: 'Drive:1' });
    expect(rule.on(told('kept-nowhere', 'Drive:1'))).toHaveLength(1);
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([]);
    // The save to Drive lands. The lesson is still kept nowhere, and Save will still ask where.
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 1 })).toEqual([{ do: 'store' }]);
    // The Save As is given its file: Save would now go into that file, and ask nothing. The words go before the write
    // begins: whoever makes a new place says so as its write begins, and those words are not to be taken away with these.
    expect(rule.on({ is: 'chosen', press: 2, place: 'A.op', at: 1 })).toEqual([gone, { do: 'write', write: 2, place: 'A.op', lesson: 'Cells' }]);
    expect(rule.on({ is: 'pressed', what: 'save', at: 1 })).toEqual([]);
    // Said while the lesson is on its way, the words are not shown.
    expect(rule.on(told('kept-nowhere', 'Drive:1'))).toEqual([]);
    // The write fails. That it failed is what the teacher is told, and it stays through a change.
    expect(rule.on({ is: 'ended', write: 2, how: { worked: false, message: '“A.op” could not be saved.' }, at: 1 })).toEqual([{ do: 'notice', text: '“A.op” could not be saved.' }]);
    expect(rule.on({ is: 'changed', at: 2 })).toEqual([]);
  });

  it('for words that the lesson is kept nowhere: take them away when an add-on takes the lesson up; and for words that it is not kept in a place: take them away when it comes to be kept there', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    rule.on({ is: 'let-go', place: 'Drive:1' });
    rule.on(told('kept-nowhere', 'Drive:1'));
    expect(rule.on({ is: 'taken-up', place: 'Drive:1' })).toEqual([gone]);

    rule.on(told('not-kept', 'Drive:2'));
    expect(rule.on({ is: 'let-go', place: 'Drive:1' })).toEqual([{ do: 'unsaved' }, { do: 'store' }]);
    expect(rule.on({ is: 'taken-up', place: 'Drive:2' })).toEqual([gone]);
  });

  it('for words that the lesson has not been saved in the place it is kept in: leave them at a change, and when a save there fails; take them away when a save of it there works', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    const notSaved = told('not-saved-here', 'Drive:1');
    expect(rule.on(notSaved)).toEqual([{ do: 'notice', text: notSaved.text }]);
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([]);
    rule.on({ is: 'pressed', what: 'save', at: 1 });
    // A notice that a save failed takes their place, as any notice does.
    expect(rule.on({ is: 'ended', write: 1, how: { worked: false, message: 'It could not be saved.' }, at: 1 })).toEqual([{ do: 'notice', text: 'It could not be saved.' }]);
    rule.on(notSaved);
    rule.on({ is: 'pressed', what: 'save', at: 1 });
    expect(rule.on({ is: 'ended', write: 2, how: { worked: true }, at: 1 })).toEqual([{ do: 'saved', place: 'Drive:1', at: 1 }, { do: 'store' }, gone]);
  });

  it('for words that the lesson has not been saved in the place it is kept in: take them away when a Save As elsewhere works, for Save will then write it elsewhere; when the add-on lets the lesson go; and leave them when another lesson’s save lands there', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    const notSaved = told('not-saved-here', 'Drive:1');
    rule.on(notSaved);
    rule.on({ is: 'pressed', what: 'save-as', at: 1 });
    rule.on({ is: 'chosen', press: 1, place: 'A.op', at: 1 });
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 1 })).toEqual([{ do: 'saved', place: 'A.op', at: 1 }, { do: 'store' }, gone]);

    const letGo = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    letGo.on(notSaved);
    expect(letGo.on({ is: 'let-go', place: 'Drive:1' })).toEqual([{ do: 'unsaved' }, { do: 'store' }, gone]);

    const other = new Saving<string, string, number>('Plants', 'Drive:1', 0, { at: 0 });
    other.on({ is: 'pressed', what: 'save', at: 1 });
    other.on({ is: 'opened', lesson: 'Cells', kept: 'Drive:1', at: 0, saved: null });
    other.on(notSaved);
    expect(other.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'unsaved' }, { do: 'store' }]);
  });

  it('for words that are so only while whoever said them is there: take them away when that one goes, whatever else they say; leave them when another goes; and leave other words', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    const addon = { an: 'add-on' };
    rule.on({ is: 'told', text: 'Opening the lesson…', of: NOT_OF_KEEPING, by: addon });
    expect(rule.on({ is: 'sayer-gone', by: { another: 'add-on' } })).toEqual([]);
    expect(rule.on({ is: 'sayer-gone', by: addon })).toEqual([gone]);
    // Words on where the lesson is kept that also name the add-on's menu go with it, though the lesson is kept nowhere still.
    rule.on({ ...told('kept-nowhere', 'Drive:1'), by: addon });
    expect(rule.on({ is: 'sayer-gone', by: addon })).toEqual([gone]);
    rule.on({ is: 'told', text: 'What is on the clipboard cannot be pasted.', of: NOT_OF_KEEPING });
    expect(rule.on({ is: 'sayer-gone', by: addon })).toEqual([]);
    // A notice that a save failed is not the add-on's to take away.
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    rule.on({ is: 'not-chosen', press: 1, message: 'The Save window could not be shown.' });
    expect(rule.on({ is: 'sayer-gone', by: addon })).toEqual([]);
  });

  it('for a save that failed, with advice of use only while whoever gives it is there: when that one goes, say what happened still, with what can be done then, until a save that works makes it untrue', () => {
    const addon = { an: 'add-on' };
    const failed = { message: 'It was not saved.', advice: 'Use the add-on’s item.', by: addon, onceGone: 'Use Save As.' };
    const still = { do: 'notice', text: 'It was not saved. Use Save As.' };
    const written = new Saving<string, string, number>('Cells', 'A.op', 0, null);
    written.on({ is: 'pressed', what: 'save', at: 0 });
    expect(written.on({ is: 'ended', write: 1, how: { worked: false, ...failed }, at: 0 })).toEqual([{ do: 'notice', text: 'It was not saved. Use the add-on’s item.' }]);
    expect(written.on({ is: 'sayer-gone', by: addon })).toEqual([still]);
    expect(written.on({ is: 'sayer-gone', by: addon })).toEqual([]);
    written.on({ is: 'pressed', what: 'save', at: 0 });
    expect(written.on({ is: 'ended', write: 2, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, gone, { do: 'store' }]);

    // Of no place yet, as when the place could not be asked for.
    const asked = new Saving<string, string, number>('Cells', null, 0, null);
    asked.on({ is: 'pressed', what: 'save-new', at: 0 });
    expect(asked.on({ is: 'not-chosen', press: 1, ...failed })).toEqual([{ do: 'notice', text: 'It was not saved. Use the add-on’s item.' }]);
    expect(asked.on({ is: 'sayer-gone', by: addon })).toEqual([still]);
    // Of a lesson that has left the window, only what happened is said, and it is so whoever is there.
    asked.on({ is: 'pressed', what: 'save-new', at: 0 });
    asked.on({ is: 'opened', lesson: 'Plants', kept: null, at: 0, saved: null });
    expect(asked.on({ is: 'not-chosen', press: 2, ...failed })).toEqual([{ do: 'notice', text: 'It was not saved.' }]);
    expect(asked.on({ is: 'sayer-gone', by: addon })).toEqual([]);
  });

  it('for a lesson let go by the add-on that kept it: it is not saved; and taken up again in a place where nothing this window wrote was of this lesson: nothing more', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 });
    rule.on({ is: 'opened', lesson: 'Cells, opened again', kept: 'Drive:1', at: 0, saved: null });
    expect(rule.on({ is: 'let-go', place: 'Drive:1' })).toEqual([{ do: 'unsaved' }, { do: 'store' }]);
    expect(rule.on({ is: 'taken-up', place: 'Drive:1' })).toEqual([]);
  });

  it('for a lesson taken up again in a place whose last write from this window was of this lesson: it is saved as that write left it, and that is stored', () => {
    const rule = new Saving<string, string, number>('Cells', 'Drive:1', 0, { at: 0 });
    rule.on({ is: 'pressed', what: 'save', at: 3 });
    rule.on({ is: 'let-go', place: 'Drive:1' });
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 3 })).toEqual([{ do: 'store' }]);
    expect(rule.on({ is: 'taken-up', place: 'Drive:1' })).toEqual([{ do: 'saved', place: 'Drive:1', at: 3 }, { do: 'store' }]);
  });

  it('for words that the lesson has been changed since its place was written: do not show them when nothing has changed; show them; leave them when the place is written with the lesson as it was; take them away when the changes are undone, and do not say them again; and take them away when a Save As elsewhere works', () => {
    const since = { is: 'told', text: 'Only some of “A.op” is saved.', of: { changedSince: 'A.op' } } as const;
    const shown = [{ do: 'notice', text: 'Only some of “A.op” is saved.' }];
    const rule = new Saving<string, string, number>('Cells', 'A.op', 0, { at: 0 });
    expect(rule.on(since)).toEqual([]);
    rule.on({ is: 'changed', at: 1 });
    expect(rule.on(since)).toEqual(shown);
    // A save there lands, of the lesson as it was before one more change: some of it is still not saved.
    rule.on({ is: 'pressed', what: 'save', at: 1 });
    rule.on({ is: 'changed', at: 2 });
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 2 })).toEqual([{ do: 'saved', place: 'A.op', at: 1 }, { do: 'store' }]);
    // The change is undone: the lesson is as the file holds it.
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([gone]);
    expect(rule.on({ is: 'changed', at: 2 })).toEqual([]);

    expect(rule.on(since)).toEqual(shown);
    rule.on({ is: 'pressed', what: 'save-as', at: 2 });
    rule.on({ is: 'chosen', press: 2, place: 'B.op', at: 2 });
    expect(rule.on({ is: 'ended', write: 2, how: { worked: true }, at: 2 })).toEqual([{ do: 'saved', place: 'B.op', at: 2 }, { do: 'store' }, gone]);
  });

  it('for a write that failed with words on where the lesson is kept: show them as such words, which stay while they are so, through a change and a later save that works; and not as a notice that a save failed', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    rule.on({ is: 'pressed', what: 'save-new', at: 0 });
    rule.on({ is: 'chosen', press: 1, place: 'new', at: 0 });
    const made = '“Cells” is in Drive. The lesson in this window is not kept there.';
    expect(rule.on({ is: 'ended', write: 1, how: { worked: false, message: made, of: { notKept: 'Drive:7' } }, at: 0 })).toEqual([{ do: 'notice', text: made }]);
    expect(rule.on({ is: 'changed', at: 1 })).toEqual([]);
    rule.on({ is: 'pressed', what: 'save-as', at: 1 });
    rule.on({ is: 'chosen', press: 2, place: 'A.op', at: 1 });
    expect(rule.on({ is: 'ended', write: 2, how: { worked: true }, at: 1 })).toEqual([{ do: 'saved', place: 'A.op', at: 1 }, { do: 'store' }]);
    expect(rule.on({ is: 'dismissed' })).toEqual([gone]);
  });

  it('for a write that is taking long, when other words take the place of that: say it again once those words are dismissed, if it has not ended; and if the teacher dismisses that, say it no more', () => {
    const rule = new Saving<string, string, number>('Cells', 'A.op', 0, { at: 0 });
    const long = [{ do: 'notice', text: 'It is taking long. Use Save As.' }];
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    expect(rule.on({ is: 'slow', write: 1, message: 'It is taking long.', advice: 'Use Save As.' })).toEqual(long);
    rule.on({ is: 'told', text: 'What is on the clipboard cannot be pasted.', of: NOT_OF_KEEPING });
    expect(rule.on({ is: 'dismissed' })).toEqual(long);
    expect(rule.on({ is: 'dismissed' })).toEqual([gone]);
    expect(rule.on({ is: 'dismissed' })).toEqual([]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);

    // Other words that are still showing when the write ends are left, and nothing is said of it after.
    rule.on({ is: 'pressed', what: 'save', at: 0 });
    rule.on({ is: 'slow', write: 2, message: 'It is taking long.', advice: 'Use Save As.' });
    rule.on({ is: 'told', text: 'What is on the clipboard cannot be pasted.', of: NOT_OF_KEEPING });
    expect(rule.on({ is: 'ended', write: 2, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }]);
    expect(rule.on({ is: 'dismissed' })).toEqual([gone]);
  });

  it('for a new place made for a lesson that has since left the window: nothing', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    rule.on({ is: 'pressed', what: 'save-new', at: 0 });
    rule.on({ is: 'chosen', press: 1, place: 'new', at: 0 });
    rule.on({ is: 'opened', lesson: 'Plants', kept: null, at: 0, saved: null });
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true, as: 'Drive:7' }, at: 0 })).toEqual([]);
    // The lesson in the window is kept nowhere still.
    expect(rule.on({ is: 'pressed', what: 'save', at: 0 })).toEqual([{ do: 'ask', press: 2, how: 'anywhere' }]);
  });

  it('for what changes nothing: nothing. A notice dismissed when none shows, a place chosen twice for one press, a write ended twice', () => {
    const rule = new Saving<string, string, number>('Cells', null, 0, null);
    expect(rule.on({ is: 'dismissed' })).toEqual([]);
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    expect(rule.on({ is: 'chosen', press: 1, place: 'A.op', at: 0 })).toHaveLength(1);
    expect(rule.on({ is: 'chosen', press: 1, place: 'B.op', at: 0 })).toEqual([]);
    expect(rule.on({ is: 'not-chosen', press: 1 })).toEqual([]);
    // And for a press that waits its turn at the place chosen for it.
    rule.on({ is: 'pressed', what: 'save-as', at: 0 });
    expect(rule.on({ is: 'chosen', press: 2, place: 'A.op', at: 0 })).toEqual([]);
    expect(rule.on({ is: 'chosen', press: 2, place: 'B.op', at: 0 })).toEqual([]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([{ do: 'saved', place: 'A.op', at: 0 }, { do: 'store' }, { do: 'write', write: 2, place: 'A.op', lesson: 'Cells' }]);
    expect(rule.on({ is: 'ended', write: 1, how: { worked: true }, at: 0 })).toEqual([]);
  });
});
