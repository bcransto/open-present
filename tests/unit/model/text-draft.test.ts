import { describe, expect, it } from 'vitest';
import { changeBetween, colorControlOf, colorOf, colored, editKindOf, followed, linkControlOf, linkOf, linked, marked, marksOf, redone, replaced, selected, startDraft, undone } from '../../../src/model/text-draft';
import { TEXT_MARKS, hasMark, piecesOf, runsIn } from '../../../src/model/runs';
import type { TextRun } from '../../../src/format';
import type { EditKind, TextDraft } from '../../../src/model/text-draft';
import { numbersFrom } from '../../helpers/numbers';

/** Types letters one at a time at the caret, as keys do. */
function type(draft: TextDraft, letters: string): TextDraft {
  let now = draft;
  for (const letter of Array.from(letters)) now = replaced(now, Math.min(now.selection.anchor, now.selection.focus), Math.max(now.selection.anchor, now.selection.focus), letter, 'typing');
  return now;
}

/** Deletes the character before the caret, as Backspace does. */
const backspace = (draft: TextDraft): TextDraft => replaced(draft, draft.selection.focus - 1, draft.selection.focus, '', 'deleting');

/** Moves the caret, as an arrow or a click does. */
const caretAt = (draft: TextDraft, offset: number): TextDraft => selected(draft, offset, offset);

/** The words at each step back from a draft, newest first, as Undo pressed until it does nothing gives them. */
function wordsBack(draft: TextDraft): string[] {
  const seen = [draft.words];
  for (let now = undone(draft); now.words !== seen.at(-1) || now.undoable.length > 0; now = undone(now)) {
    seen.push(now.words);
    if (now.undoable.length === 0) break;
  }
  return seen;
}

/** True if an offset is not between the two halves of a character that takes two. */
const isWhole = (words: string, offset: number): boolean =>
  offset >= 0 && offset <= words.length && !(offset > 0 && offset < words.length && /[\uD800-\uDBFF]/.test(words[offset - 1]!) && /[\uDC00-\uDFFF]/.test(words[offset]!));

describe('a draft of a text box being typed in', () => {
  it('starts with the words of the box, the caret at their end and nothing to undo', () => {
    const draft = startDraft('Heat');
    expect(draft.words).toBe('Heat');
    expect(draft.selection).toEqual({ anchor: 4, focus: 4 });
    expect(undone(draft)).toBe(draft);
    expect(redone(draft)).toBe(draft);
  });

  it('changes its words in one way: a span of them replaced by other words, with the caret left after those', () => {
    const draft = replaced(startDraft('Heat rises'), 5, 10, 'falls', 'other');
    expect(draft.words).toBe('Heat falls');
    expect(draft.selection).toEqual({ anchor: 10, focus: 10 });
    expect(replaced(draft, 0, 0, 'The ', 'other').words).toBe('The Heat falls');
    expect(replaced(draft, 4, 10, '', 'other').words).toBe('Heat');
  });

  it('leaves the selection where it is told the change left it', () => {
    const dropped = replaced(startDraft('Heat rises'), 5, 5, 'never ', 'other', { anchor: 5, focus: 11 });
    expect(dropped.selection).toEqual({ anchor: 5, focus: 11 });
  });

  it('is the same draft after a change that changes nothing', () => {
    const draft = startDraft('Heat');
    expect(replaced(draft, 2, 2, '', 'typing')).toBe(draft);
    expect(selected(draft, 4, 4)).toBe(draft);
  });

  it('keeps a span and a selection inside the words, and the right way round', () => {
    const draft = startDraft('Heat');
    expect(replaced(draft, 9, 2, '!', 'other').words).toBe('He!');
    expect(replaced(draft, -3, 1, '', 'other').words).toBe('eat');
    expect(selected(draft, -1, 99).selection).toEqual({ anchor: 0, focus: 4 });
    // A selection made backwards stays backwards: its anchor is where it was begun.
    expect(selected(draft, 3, 1).selection).toEqual({ anchor: 3, focus: 1 });
  });

  it('never splits a character that takes two: a span grows to take the whole of it, and a caret steps back before it', () => {
    const draft = startDraft('a🙂b');
    expect(selected(draft, 2, 2).selection).toEqual({ anchor: 1, focus: 1 });
    expect(replaced(draft, 2, 2, 'x', 'other').words).toBe('ax🙂b');
    expect(replaced(draft, 1, 2, '', 'other').words).toBe('ab');
    expect(replaced(draft, 2, 3, '', 'other').words).toBe('ab');
    expect(replaced(draft, 2, 4, '', 'other').words).toBe('a');
  });
});

describe('undoing in a draft', () => {
  it('takes back a run of typing in one step, and puts it back in one', () => {
    const typedIn = type(startDraft(''), 'Heat rises');
    const back = undone(typedIn);
    expect(back.words).toBe('');
    expect(back.selection).toEqual({ anchor: 0, focus: 0 });
    expect(undone(back)).toBe(back);
    const again = redone(back);
    expect(again.words).toBe('Heat rises');
    expect(again.selection).toEqual({ anchor: 10, focus: 10 });
    expect(redone(again)).toBe(again);
  });

  it('counts a line break typed as typing', () => {
    const draft = replaced(type(startDraft(''), 'Heat'), 4, 4, '\n', 'typing');
    expect(wordsBack(type(draft, 'rises'))).toEqual(['Heat\nrises', '']);
  });

  it('begins a new step when the caret has been moved, even there and back', () => {
    const moved = caretAt(caretAt(type(startDraft(''), 'Heat'), 3), 4);
    expect(wordsBack(type(moved, ' rises'))).toEqual(['Heat rises', 'Heat', '']);
  });

  it('begins a new step when deleting follows typing, and typing after that deleting is part of its step', () => {
    let draft = type(startDraft(''), 'Heat rises');
    draft = backspace(backspace(backspace(draft)));
    draft = type(draft, 'ng');
    expect(wordsBack(draft)).toEqual(['Heat ring', 'Heat rises', '']);
    // Deleting again, after that typing, is a step of its own once more.
    expect(wordsBack(type(backspace(draft), 'k'))).toEqual(['Heat rink', 'Heat ring', 'Heat rises', '']);
  });

  it('takes single characters deleted one after another as one step, whichever of the two keys deleted them', () => {
    let draft = caretAt(type(startDraft(''), 'abcdef'), 4);
    draft = backspace(backspace(draft));
    draft = replaced(draft, 2, 3, '', 'deleting');
    expect(wordsBack(draft)).toEqual(['abf', 'abcdef', '']);
  });

  it('begins a step with each word or line deleted, which single characters deleted after it are part of, and typing after those', () => {
    let draft = type(startDraft(''), 'one two three');
    draft = replaced(draft, 8, 13, '', 'deletingMore');
    draft = replaced(draft, 4, 8, '', 'deletingMore');
    expect(wordsBack(draft)).toEqual(['one ', 'one two ', 'one two three', '']);
    draft = type(backspace(draft), 's');
    expect(wordsBack(draft)).toEqual(['ones', 'one two ', 'one two three', '']);
    // A word deleted after single characters is a step of its own all the same.
    draft = replaced(backspace(type(startDraft(''), 'one two')), 4, 6, '', 'deletingMore');
    expect(wordsBack(draft)).toEqual(['one ', 'one tw', 'one two', '']);
  });

  it('makes a step of each paste, cut and drop, with nothing joined to it before or after', () => {
    let draft = type(startDraft(''), 'ab');
    draft = replaced(draft, 2, 2, 'PP', 'other');
    draft = replaced(draft, 4, 4, 'PP', 'other');
    draft = type(draft, 'cd');
    expect(wordsBack(draft)).toEqual(['abPPPPcd', 'abPPPP', 'abPP', 'ab', '']);
  });

  it('joins what a composing keyboard commits to the typing before it, and nothing to that', () => {
    let draft = type(startDraft(''), 'ab');
    draft = replaced(draft, 2, 2, 'か', 'composed');
    draft = replaced(draft, 3, 3, 'き', 'composed');
    draft = type(draft, 'cd');
    expect(wordsBack(draft)).toEqual(['abかきcd', 'abかき', 'abか', '']);
  });

  it('puts the selection back as it was before the step, and after redoing as it was left by the step', () => {
    let draft = selected(type(startDraft(''), 'Heat rises'), 0, 4);
    draft = type(draft, 'It');
    // The caret wanders off before Undo is asked for.
    const back = undone(caretAt(draft, 0));
    expect(back.words).toBe('Heat rises');
    expect(back.selection).toEqual({ anchor: 0, focus: 4 });
    const again = redone(back);
    expect(again.words).toBe('It rises');
    expect(again.selection).toEqual({ anchor: 2, focus: 2 });
  });

  it('has nothing to redo once something new is typed, and begins a new step after an undo or a redo', () => {
    const back = undone(type(startDraft(''), 'Heat'));
    const other = type(back, 'Cold');
    expect(redone(other)).toBe(other);
    expect(wordsBack(type(redone(back), '!'))).toEqual(['Heat!', 'Heat', '']);
  });

  it('begins a new step with what is typed after an undo that leaves steps to undo, and after a redo', () => {
    // Two steps, the second still open when it is undone.
    const two = type(caretAt(type(startDraft(''), 'Heat rises'), 4), '!');
    expect(wordsBack(two)).toEqual(['Heat! rises', 'Heat rises', '']);
    // What is typed next is not part of the step that is left, though that step was typing too.
    expect(wordsBack(type(undone(two), '?'))).toEqual(['Heat? rises', 'Heat rises', '']);
    // Nor part of the step that a redo put back.
    expect(wordsBack(type(redone(undone(two)), '?'))).toEqual(['Heat!? rises', 'Heat! rises', 'Heat rises', '']);
  });

  it('remembers the selection it was last told of, whatever else has the keyboard since', () => {
    const draft = selected(type(startDraft(''), 'Heat rises'), 5, 10);
    expect(draft.selection).toEqual({ anchor: 5, focus: 10 });
    expect(draft.words).toBe('Heat rises');
  });
});

describe('the marks on the words of a draft', () => {
  const BOLD = { bold: true };
  /** A draft of "Heat rises" with "Heat" bold, and the caret at its end. */
  const heat = (): TextDraft => startDraft('Heat rises', [{ start: 0, end: 4, bold: true }]);
  const select = (draft: TextDraft, from: number, to: number): TextDraft => selected(draft, from, to);

  it('are those the box had, and none for a box with none', () => {
    expect(heat().runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(startDraft('Heat').runs).toEqual([]);
  });

  it('move with the words: letters typed before them push them along, and letters deleted take theirs with them', () => {
    expect(type(caretAt(heat(), 0), 'A ').runs).toEqual([{ start: 0, end: 6, bold: true }]);
    expect(type(caretAt(heat(), 5), 'air ').runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(replaced(heat(), 2, 7, '', 'deleting').runs).toEqual([{ start: 0, end: 2, bold: true }]);
  });

  it('are given to new letters as the letter before has them, and at the very start as the first letter has them', () => {
    expect(type(caretAt(heat(), 4), 'ed').runs).toEqual([{ start: 0, end: 6, bold: true }]);
    expect(type(caretAt(heat(), 10), '!').runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(type(caretAt(startDraft('Heat rises', [{ start: 5, end: 10, bold: true }]), 0), 'x').runs).toEqual([{ start: 6, end: 11, bold: true }]);
  });

  it('are given to words put in place of others as the first of those had them', () => {
    expect(replaced(heat(), 2, 7, 'XY', 'other').runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(replaced(heat(), 4, 10, ' sinks', 'other').runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(followed(select(heat(), 0, 10), 'Cold', { anchor: 4, focus: 4 }, 'typing').runs).toEqual([{ start: 0, end: 4, bold: true }]);
  });

  it('are changed over the words selected by pressing a mark: on if any of them is without it, and off if all have it', () => {
    const all = marked(select(heat(), 0, 10), 'bold');
    expect(all.runs).toEqual([{ start: 0, end: 10, bold: true }]);
    expect(all.selection).toEqual({ anchor: 0, focus: 10 });
    expect(marked(all, 'bold').runs).toEqual([]);
    expect(marked(select(heat(), 7, 5), 'italic').runs).toEqual([{ start: 0, end: 4, bold: true }, { start: 5, end: 7, italic: true }]);
  });

  it('never hold a letter both below the line and above it: one takes the place of the other', () => {
    const lowered = marked(select(startDraft('x2'), 1, 2), 'sub');
    expect(lowered.runs).toEqual([{ start: 1, end: 2, shift: 'sub' }]);
    expect(marked(lowered, 'super').runs).toEqual([{ start: 1, end: 2, shift: 'super' }]);
    expect(marked(marked(lowered, 'super'), 'super').runs).toEqual([]);
  });

  it('make a mark pressed over selected words a step of its own to undo, which Redo puts back', () => {
    const typed = type(startDraft(''), 'Heat');
    const bold = marked(select(typed, 0, 4), 'bold');
    expect(undone(bold)).toMatchObject({ words: 'Heat', runs: [], selection: { anchor: 0, focus: 4 } });
    expect(redone(undone(bold))).toMatchObject({ words: 'Heat', runs: [{ start: 0, end: 4, bold: true }], selection: { anchor: 0, focus: 4 } });
    expect(undone(undone(bold)).words).toBe('');
    // Typing after it is a new step, and takes the marks with it when undone.
    const more = type(caretAt(bold, 4), 'ed');
    expect(more.runs).toEqual([{ start: 0, end: 6, bold: true }]);
    expect(undone(more)).toMatchObject({ words: 'Heat', runs: [{ start: 0, end: 4, bold: true }] });
  });

  it('with only a caret, set what is typed next and change no word, so there is nothing to undo', () => {
    const ready = marked(heat(), 'italic');
    expect(ready.runs).toEqual(heat().runs);
    expect(ready.undoable).toEqual([]);
    expect(marksOf(ready)).toEqual({ italic: true });
    expect(type(ready, 'ab').runs).toEqual([{ start: 0, end: 4, bold: true }, { start: 10, end: 12, italic: true }]);
    // Pressed twice it is as it was.
    expect(marksOf(marked(ready, 'italic'))).toEqual({});
    expect(type(marked(ready, 'italic'), 'ab').runs).toEqual(heat().runs);
  });

  it('go on being typed as set through the letters typed and deleted there, until the caret is put somewhere else', () => {
    const lowered = type(marked(type(startDraft(''), 'H'), 'sub'), '2');
    expect(lowered.runs).toEqual([{ start: 1, end: 2, shift: 'sub' }]);
    // A slip put right: the letter deleted, and the next still below the line.
    expect(type(backspace(lowered), '3').runs).toEqual([{ start: 1, end: 2, shift: 'sub' }]);
    // Pressed again, what follows is on the line.
    expect(type(marked(lowered, 'sub'), 'O').runs).toEqual([{ start: 1, end: 2, shift: 'sub' }]);
    // Set after bold letters and then left: the caret moved away and back types as the letter before it.
    const left = caretAt(caretAt(marked(caretAt(heat(), 4), 'bold'), 0), 4);
    expect(marksOf(left)).toEqual(BOLD);
    expect(type(left, 's').runs).toEqual([{ start: 0, end: 5, bold: true }]);
    // And set, then undone to: Undo and Redo leave nothing set.
    expect(marksOf(undone(marked(type(heat(), '!'), 'bold')))).toEqual({});
  });

  it('say what a button should show: with a caret what will be typed, and with words selected what all of them share', () => {
    expect(marksOf(caretAt(heat(), 2))).toEqual(BOLD);
    expect(marksOf(caretAt(heat(), 4))).toEqual(BOLD);
    expect(marksOf(caretAt(heat(), 5))).toEqual({});
    expect(marksOf(select(heat(), 0, 4))).toEqual(BOLD);
    expect(marksOf(select(heat(), 2, 7))).toEqual({});
  });

  it('are, for the first letter of an empty box, those the box was begun with, and after it is emptied those of the words that went', () => {
    const fresh = startDraft('', [], BOLD);
    expect(marksOf(fresh)).toEqual(BOLD);
    expect(type(fresh, 'Hi').runs).toEqual([{ start: 0, end: 2, bold: true }]);
    // Typed, undone and typed again, it is still as the box was begun.
    expect(type(undone(type(fresh, 'Hi')), 'Yo').runs).toEqual([{ start: 0, end: 2, bold: true }]);
    const emptied = replaced(select(startDraft('Heat', [{ start: 0, end: 4, italic: true }]), 0, 4), 0, 4, '', 'deleting');
    expect(marksOf(emptied)).toEqual({ italic: true });
    expect(type(emptied, 'x').runs).toEqual([{ start: 0, end: 1, italic: true }]);
    // A mark set in an empty box is typed with.
    expect(type(marked(startDraft(''), 'underline'), 'x').runs).toEqual([{ start: 0, end: 1, underline: true }]);
  });

  it('set for what is typed next are for what is typed at the caret: words changed anywhere else take the marks they would have, and end what was set', () => {
    // Bold pressed with the caret after "Heat rises", where the letters are plain.
    const set = marked(heat(), 'bold');
    expect(set.typing).toEqual(BOLD);
    // Words put in elsewhere, as a drop puts them or a script, are as the letters there are.
    const elsewhere = replaced(set, 7, 7, 'x', 'other', { anchor: 8, focus: 8 });
    expect(elsewhere.runs).toEqual([{ start: 0, end: 4, bold: true }]);
    expect(elsewhere.typing).toBeNull();
    // And words taken out elsewhere end it as well.
    expect(replaced(set, 5, 7, '', 'other').typing).toBeNull();
    // At the caret it holds, for a letter put in and for the one before the caret taken out.
    expect(replaced(set, 10, 10, 'x', 'typing').runs).toEqual([{ start: 0, end: 4, bold: true }, { start: 10, end: 11, bold: true }]);
    expect(replaced(set, 9, 10, '', 'deleting').typing).toEqual(BOLD);
  });

  it('keep a mark this version does not know on the letters that have it, and give it to letters typed after them', () => {
    const later = startDraft('Heat', [{ start: 0, end: 4, highlight: '#ffe066' } as TextRun]);
    expect(type(later, 's').runs).toEqual([{ start: 0, end: 5, highlight: '#ffe066' }]);
    expect(marked(selected(later, 0, 2), 'bold').runs).toEqual([{ start: 0, end: 2, bold: true, highlight: '#ffe066' }, { start: 2, end: 4, highlight: '#ffe066' }]);
  });
});

describe('a web link on the words of a draft', () => {
  const HEAT = 'https://example.com/heat';
  const LIGHT = 'https://example.org/light';
  /** A draft of "Read this page now" with "this page" a link, and the caret at its end. */
  const page = (): TextDraft => startDraft('Read this page now', [{ start: 5, end: 14, link: HEAT }]);
  const link = (start: number, end: number, address = HEAT): TextRun => ({ start, end, link: address });

  it('tells the control for it what to show: the one link at the caret or over the selection, and whether an address or a removal would change anything', () => {
    const whole = { address: HEAT, start: 5, end: 14 };
    // A caret inside the link: the link, which can be changed or taken off.
    expect(linkControlOf(caretAt(page(), 8))).toEqual({ link: whole, canSet: true, canRemove: true });
    // A caret at its edge or in other words: nothing to put an address on, and nothing to take off.
    for (const at of [5, 14, 2, 18]) expect(linkControlOf(caretAt(page(), at)), String(at)).toEqual({ link: null, canSet: false, canRemove: false });
    // Words selected within it, and words that reach outside it: those show no one link, and still have one to take off.
    expect(linkControlOf(selected(page(), 6, 9))).toEqual({ link: whole, canSet: true, canRemove: true });
    expect(linkControlOf(selected(page(), 9, 2))).toEqual({ link: null, canSet: true, canRemove: true });
    // Words selected that have no link on any letter.
    expect(linkControlOf(selected(page(), 0, 4))).toEqual({ link: null, canSet: true, canRemove: false });
  });

  it('grows by what is typed inside it, a line break too, and not by what is typed at its end or its start', () => {
    expect(type(caretAt(page(), 9), ' big').runs).toEqual([link(5, 18)]);
    expect(type(caretAt(page(), 9), '\n').runs).toEqual([link(5, 15)]);
    expect(type(caretAt(page(), 14), 's').runs).toEqual([link(5, 14)]);
    expect(type(caretAt(page(), 5), 'all ').runs).toEqual([link(9, 18)]);
  });

  it('takes in what is pasted inside it, and not what is pasted at its edge', () => {
    expect(replaced(caretAt(page(), 9), 9, 9, ' one', 'other').runs).toEqual([link(5, 18)]);
    expect(replaced(caretAt(page(), 14), 14, 14, ' one', 'other').runs).toEqual([link(5, 14)]);
    expect(replaced(caretAt(page(), 5), 5, 5, 'one ', 'other').runs).toEqual([link(9, 18)]);
  });

  it('shrinks by what is deleted or cut from it, and is gone with its last letter', () => {
    expect(replaced(page(), 7, 12, '', 'deleting').runs).toEqual([link(5, 9)]);
    expect(replaced(page(), 2, 7, '', 'other').runs).toEqual([link(2, 9)]);
    expect(replaced(page(), 5, 14, '', 'other').runs).toEqual([]);
  });

  it('is put on the words selected, as a step of its own that Undo takes back and Redo puts on again, with the words still selected', () => {
    const plain = selected(startDraft('Read this page now'), 5, 14);
    const made = linked(plain, HEAT);
    expect(made).toMatchObject({ words: 'Read this page now', runs: [link(5, 14)], selection: { anchor: 5, focus: 14 } });
    expect(undone(made)).toMatchObject({ runs: [], selection: { anchor: 5, focus: 14 }, undoable: [] });
    expect(redone(undone(made))).toMatchObject({ runs: [link(5, 14)], selection: { anchor: 5, focus: 14 } });
    // Whichever way the words were selected, and over other marks, which stay.
    expect(linked(selected(startDraft('Read this', [{ start: 0, end: 9, bold: true }]), 9, 5), HEAT).runs).toEqual([{ start: 0, end: 5, bold: true }, { start: 5, end: 9, bold: true, link: HEAT }]);
  });

  it('is put on exactly the words selected, over any link some of them had', () => {
    expect(linked(selected(page(), 10, 18), LIGHT).runs).toEqual([link(5, 10), link(10, 18, LIGHT)]);
    expect(linked(selected(page(), 7, 9), LIGHT).runs).toEqual([link(5, 7), link(7, 9, LIGHT), link(9, 14)]);
  });

  it('is changed as a whole, and taken off as a whole, with only a caret inside it', () => {
    const inside = caretAt(page(), 9);
    const changed = linked(inside, LIGHT);
    expect(changed).toMatchObject({ runs: [link(5, 14, LIGHT)], selection: { anchor: 9, focus: 9 } });
    expect(undone(changed)).toMatchObject({ runs: [link(5, 14)], selection: { anchor: 9, focus: 9 } });
    const off = linked(inside, null);
    expect(off.runs).toEqual([]);
    expect(undone(off).runs).toEqual([link(5, 14)]);
    // A link whose words are not all marked alike is still one link.
    const mixed = caretAt(startDraft('Read this page now', [link(5, 9), { start: 9, end: 14, bold: true, link: HEAT }]), 7);
    expect(linked(mixed, null).runs).toEqual([{ start: 9, end: 14, bold: true }]);
  });

  it('is taken off the words selected and no others', () => {
    expect(linked(selected(page(), 0, 9), null).runs).toEqual([link(9, 14)]);
  });

  it('is a step even in the middle of typing, and ends the step that was being typed', () => {
    const typed = type(startDraft(''), 'Heat');
    const made = linked(selected(typed, 0, 4), HEAT);
    const more = type(caretAt(made, 2), 'x');
    expect(more.undoable).toHaveLength(3);
    expect(undone(more).runs).toEqual([link(0, 4)]);
    expect(undone(undone(more)).runs).toEqual([]);
    // With the caret left where it is: typing, the address changed, typing again are three steps, and Undo takes the last typing alone.
    const on = type(linked(type(caretAt(page(), 9), 'x'), LIGHT), 'y');
    expect(on.undoable).toHaveLength(3);
    expect(undone(on)).toMatchObject({ words: 'Read thisx page now', runs: [link(5, 15, LIGHT)] });
    expect(undone(undone(on))).toMatchObject({ words: 'Read thisx page now', runs: [link(5, 15)] });
  });

  it('is left as it is, with no step made, where there is nothing to do: a caret in no link, or a link that is the same already, or none to take off', () => {
    for (const draft of [caretAt(page(), 2), caretAt(page(), 5), caretAt(page(), 14), page()]) {
      expect(linked(draft, LIGHT)).toBe(draft);
      expect(linked(draft, null)).toBe(draft);
    }
    const all = selected(page(), 5, 14);
    expect(linked(all, HEAT)).toBe(all);
    const none = selected(page(), 0, 4);
    expect(linked(none, null)).toBe(none);
  });

  it('says what the control for it shows: the link the caret or every selected word is in, all of it', () => {
    expect(linkOf(caretAt(page(), 9))).toEqual({ address: HEAT, start: 5, end: 14 });
    expect(linkOf(selected(page(), 6, 8))).toEqual({ address: HEAT, start: 5, end: 14 });
    expect(linkOf(selected(page(), 14, 5))).toEqual({ address: HEAT, start: 5, end: 14 });
    expect(linkOf(caretAt(page(), 14))).toBeNull();
    expect(linkOf(caretAt(page(), 5))).toBeNull();
    expect(linkOf(selected(page(), 2, 8))).toBeNull();
    expect(linkOf(page())).toBeNull();
  });

  it('is never among the marks set for what is typed next: a mark pressed inside a link does not carry the link out of it', () => {
    // Bold pressed with the caret before the last letter of the link, that letter deleted, and typing on: bold, and after the link.
    const set = marked(caretAt(page(), 13), 'bold');
    expect(set.typing).toEqual({ bold: true });
    const atEnd = replaced(set, 13, 14, '', 'deleting');
    expect(type(atEnd, 's').runs).toEqual([link(5, 13), { start: 13, end: 14, bold: true }]);
    // Typed where the mark was pressed, it is bold and in the link, since that is where it is.
    expect(type(set, 'x').runs).toEqual([link(5, 13), { start: 13, end: 14, bold: true, link: HEAT }, link(14, 15)]);
  });

  it('is not typed on with in a box emptied of linked words, though their other marks are', () => {
    const emptied = replaced(selected(startDraft('Heat', [{ start: 0, end: 4, italic: true, link: HEAT }]), 0, 4), 0, 4, '', 'deleting');
    expect(emptied.typing).toEqual({ italic: true });
    expect(marksOf(emptied)).toEqual({ italic: true });
    expect(type(emptied, 'x').runs).toEqual([{ start: 0, end: 1, italic: true }]);
  });
});

describe('a color on the words of a draft', () => {
  const INK = '#1c2530';
  const RED = '#c0392b';
  const GREEN = '#1e7b34';
  const HEAT = 'https://example.com/heat';
  const red = (start: number, end: number): TextRun => ({ start, end, color: RED });
  /** A draft of "Heat rises fast" with "rises" red, and the caret at its end. */
  const rises = (): TextDraft => startDraft('Heat rises fast', [red(5, 10)]);

  it('is put on the words selected, in place of any they had, as a step of its own that Undo takes back and Redo puts on again, with the words still selected', () => {
    const green = colored(selected(rises(), 0, 7), GREEN);
    expect(green).toMatchObject({ words: 'Heat rises fast', runs: [{ start: 0, end: 7, color: GREEN }, red(7, 10)], selection: { anchor: 0, focus: 7 } });
    expect(green.undoable).toHaveLength(1);
    expect(undone(green)).toMatchObject({ runs: [red(5, 10)], selection: { anchor: 0, focus: 7 } });
    expect(redone(undone(green)).runs).toEqual(green.runs);
    // Selected from the end back to the start, it is the same letters.
    expect(colored(selected(rises(), 7, 0), GREEN).runs).toEqual(green.runs);
  });

  it('leaves the other marks of the words it is put on, and the link they are in', () => {
    const draft = startDraft('Heat rises', [{ start: 0, end: 4, bold: true, link: HEAT }]);
    expect(colored(selected(draft, 2, 7), RED).runs).toEqual([{ start: 0, end: 2, bold: true, link: HEAT }, { start: 2, end: 4, bold: true, link: HEAT, color: RED }, red(4, 7)]);
  });

  it('is a step even in the middle of typing, and ends the step that was being typed', () => {
    const typed = type(startDraft(''), 'Heat');
    const more = type(caretAt(colored(selected(typed, 0, 4), RED), 4), 'ed');
    expect(more.runs).toEqual([red(0, 6)]);
    expect(wordsBack(more)).toEqual(['Heated', 'Heat', 'Heat', '']);
    expect(undone(undone(more)).runs).toEqual([]);
    // Though the words were left selected by the typing itself, and what is typed over them next is typing too.
    const over = type(colored(replaced(startDraft(''), 0, 0, 'Heat', 'typing', { anchor: 0, focus: 4 }), RED), 'x');
    expect(wordsBack(over)).toEqual(['x', 'Heat', 'Heat', '']);
  });

  it('is the same draft, with no step made, when every word selected has that color already', () => {
    const draft = selected(rises(), 5, 10);
    expect(colored(draft, RED)).toBe(draft);
  });

  it('with only a caret, is the color of what is typed next and changes no word, so there is nothing to undo', () => {
    const ready = colored(caretAt(rises(), 4), GREEN);
    expect(ready.runs).toEqual(rises().runs);
    expect(ready.undoable).toEqual([]);
    expect(type(ready, 'ed').runs).toEqual([{ start: 4, end: 6, color: GREEN }, red(7, 12)]);
    // It is kept with a mark set beside it, whichever was set first, and dropped when the caret is put somewhere else.
    expect(type(marked(ready, 'bold'), 'e').runs[0]).toEqual({ start: 4, end: 5, bold: true, color: GREEN });
    expect(type(colored(marked(caretAt(rises(), 4), 'bold'), GREEN), 'e').runs[0]).toEqual({ start: 4, end: 5, bold: true, color: GREEN });
    expect(type(caretAt(caretAt(ready, 0), 4), 'ed').runs).toEqual([red(7, 12)]);
  });

  it('set for what is typed next inside a web link, leaves those letters in the link', () => {
    const HEAT = 'https://example.com/heat';
    const linked = startDraft('Heat rises', [{ start: 0, end: 4, link: HEAT }]);
    expect(type(colored(caretAt(linked, 2), GREEN), 'x').runs).toEqual([{ start: 0, end: 2, link: HEAT }, { start: 2, end: 3, link: HEAT, color: GREEN }, { start: 3, end: 5, link: HEAT }]);
    // At the very end of the link the letters typed are outside it, as any are, and have the color all the same.
    expect(type(colored(caretAt(linked, 4), GREEN), 'x').runs).toEqual([{ start: 0, end: 4, link: HEAT }, { start: 4, end: 5, color: GREEN }]);
  });

  it('goes on to what is typed after colored words, as every mark but a link does, and not to what is typed before them', () => {
    expect(type(caretAt(rises(), 10), 's').runs).toEqual([red(5, 11)]);
    expect(type(caretAt(rises(), 5), 'a').runs).toEqual([red(6, 11)]);
  });

  it('is the color of words typed over colored ones, and of what is typed in a box emptied of them', () => {
    expect(replaced(rises(), 5, 15, 'falls', 'other').runs).toEqual([red(5, 10)]);
    const emptied = replaced(startDraft('Heat', [red(0, 4)]), 0, 4, '', 'deleting');
    expect(type(emptied, 'Hot').runs).toEqual([red(0, 3)]);
  });

  it('tells the control for it what to show: the one color of the words selected or of what is typed next, and none where they are not one color or are drawn as a link is', () => {
    const draft = startDraft('Heat rises fast', [red(5, 10), { start: 11, end: 13, link: HEAT }, { start: 13, end: 15, link: HEAT, color: GREEN }]);
    const shown = (from: number, to: number): string | null => colorOf(selected(draft, from, to), INK);
    expect([shown(0, 4), shown(5, 10), shown(7, 9), shown(13, 15)]).toEqual([INK, RED, RED, GREEN]);
    expect([shown(3, 7), shown(11, 13), shown(11, 15), shown(0, 15)]).toEqual([null, null, null, null]);
    // A caret: after a red letter what is typed is red, before one it is the color of the box, and inside a link with no color it is drawn as the link is.
    expect([shown(10, 10), shown(5, 5), shown(0, 0), shown(12, 12), shown(14, 14)]).toEqual([RED, INK, INK, null, GREEN]);
    // And whether it is because the words are of more than one color that there is none to show: not so for a link alone, or a caret.
    const mixed = (from: number, to: number): boolean => colorControlOf(selected(draft, from, to), INK).mixed;
    expect([mixed(3, 7), mixed(11, 15), mixed(0, 15), mixed(7, 3)]).toEqual([true, true, true, true]);
    expect([mixed(11, 13), mixed(5, 10), mixed(12, 12), mixed(5, 5)]).toEqual([false, false, false, false]);
    expect(colorControlOf(selected(draft, 5, 10), INK)).toEqual({ color: RED, mixed: false });
    // Inside a link it is still drawn as the link is, whatever mark is set for what is typed next there.
    expect(colorOf(marked(caretAt(draft, 12), 'bold'), INK)).toBeNull();
    // What was picked for the caret is shown at once, and in an empty box the color it was begun with.
    expect(colorOf(colored(caretAt(draft, 2), GREEN), INK)).toBe(GREEN);
    expect(colorOf(startDraft('', [], { color: RED }), INK)).toBe(RED);
    expect(colorOf(startDraft(''), INK)).toBe(INK);
  });
});

describe('the one change between the words as they were and as they are', () => {
  it('is none when they are the same', () => {
    expect(changeBetween('Heat', 'Heat', 4)).toBeNull();
  });

  it('is what was typed, deleted or typed over', () => {
    expect(changeBetween('Heat', 'Heat!', 5)).toEqual({ start: 4, end: 4, text: '!' });
    expect(changeBetween('Heat', 'Hat', 1)).toEqual({ start: 1, end: 2, text: '' });
    // No more than differs: the "s" both words end with was not touched.
    expect(changeBetween('Heat rises', 'Heat falls', 10)).toEqual({ start: 5, end: 9, text: 'fall' });
    expect(changeBetween('Heat rises', 'Heat cools', 10)).toEqual({ start: 5, end: 9, text: 'cool' });
    expect(changeBetween('Heat rises', 'Heat drops!', 11)).toEqual({ start: 5, end: 10, text: 'drops!' });
    expect(changeBetween('Heat', '', 0)).toEqual({ start: 0, end: 4, text: '' });
    expect(changeBetween('', 'Heat', 4)).toEqual({ start: 0, end: 0, text: 'Heat' });
  });

  it('is put where the caret was left, among letters that are all the same', () => {
    // An "a" typed in "aaa" could have gone anywhere. The caret says where it did.
    expect(changeBetween('aaa', 'aaaa', 1)).toEqual({ start: 0, end: 0, text: 'a' });
    expect(changeBetween('aaa', 'aaaa', 2)).toEqual({ start: 1, end: 1, text: 'a' });
    expect(changeBetween('aaa', 'aaaa', 4)).toEqual({ start: 3, end: 3, text: 'a' });
    // One deleted: the caret is left where it was.
    expect(changeBetween('aaa', 'aa', 0)).toEqual({ start: 0, end: 1, text: '' });
    expect(changeBetween('aaa', 'aa', 2)).toEqual({ start: 2, end: 3, text: '' });
    // Words pasted that end as the words after them begin.
    expect(changeBetween('ab ab', 'ab ab ab', 5)).toEqual({ start: 2, end: 2, text: ' ab' });
  });

  it('is still the true change when the caret is not where the change ended', () => {
    expect(changeBetween('Heat', 'Heat!', 0)).toEqual({ start: 4, end: 4, text: '!' });
    expect(changeBetween('Heat', 'eat', 3)).toEqual({ start: 0, end: 1, text: '' });
    expect(changeBetween('abc', 'xbz', 99)).toEqual({ start: 0, end: 3, text: 'xbz' });
  });

  it('takes the whole of a character that takes two, when one half of it is all that differs', () => {
    // 🙂 and 🙃 begin with the same half.
    expect(changeBetween('a🙂b', 'a🙃b', 3)).toEqual({ start: 1, end: 3, text: '🙃' });
    // 😀 and 🈀 end with the same half.
    expect(changeBetween('a😀b', 'a🈀b', 3)).toEqual({ start: 1, end: 3, text: '🈀' });
    expect(changeBetween('a🙂', 'a', 1)).toEqual({ start: 1, end: 3, text: '' });
  });
});

describe('a draft following the words in the box', () => {
  it('takes the words and the selection as they now are, as one change', () => {
    const draft = followed(startDraft('Heat'), 'Heat!', { anchor: 5, focus: 5 }, 'typing');
    expect(draft.words).toBe('Heat!');
    expect(draft.selection).toEqual({ anchor: 5, focus: 5 });
    expect(undone(draft).words).toBe('Heat');
  });

  it('notes a selection that moved with no words changed, which ends the step', () => {
    const typedIn = type(startDraft(''), 'Heat');
    const moved = followed(typedIn, 'Heat', { anchor: 1, focus: 1 }, 'typing');
    expect(moved.selection).toEqual({ anchor: 1, focus: 1 });
    expect(wordsBack(type(moved, '!'))).toEqual(['H!eat', 'Heat', '']);
  });

  it('takes words put in place of those selected as a change to exactly those, though the new begin or end with a letter the old did', () => {
    const LINK = 'https://example.com/heat';
    // "this" is a link and " page" is not. Typed over both, the first letter is put in place of all nine: it replaces letters not all in the link.
    const linked = selected(startDraft('Read this page', [{ start: 5, end: 9, link: LINK }]), 5, 14);
    expect(followed(linked, 'Read t', { anchor: 6, focus: 6 }, 'typing').runs).toEqual([]);
    // "a" is bold and "b" is not. A "b" typed over both is marked as the first of them was, and is no letter of the old words left behind.
    const bold = selected(startDraft('ab', [{ start: 0, end: 1, bold: true }]), 0, 2);
    expect(followed(bold, 'b', { anchor: 1, focus: 1 }, 'typing').runs).toEqual([{ start: 0, end: 1, bold: true }]);
    // Selected from its end to its start, the same.
    expect(followed(selected(bold, 2, 0), 'b', { anchor: 1, focus: 1 }, 'typing').runs).toEqual([{ start: 0, end: 1, bold: true }]);
    // And Undo puts back the words that were selected, selected.
    const typed = followed(linked, 'Read t', { anchor: 6, focus: 6 }, 'typing');
    expect(undone(typed)).toMatchObject({ words: 'Read this page', runs: [{ start: 5, end: 9, link: LINK }], selection: { anchor: 5, focus: 14 } });
  });

  it('goes by the words alone where they are not the old with something in place of what was selected, or the caret is not left after it', () => {
    const bold = selected(startDraft('ab cd', [{ start: 0, end: 1, bold: true }]), 0, 2);
    // A letter put in elsewhere, as a drop does it: the words selected are as they were.
    expect(followed(bold, 'ab cxd', { anchor: 5, focus: 5 }, 'other').runs).toEqual([{ start: 0, end: 1, bold: true }]);
    // Words dropped among those selected, which are left selected themselves: the letters round them keep their marks.
    expect(followed(bold, 'axb cd', { anchor: 1, focus: 2 }, 'other').runs).toEqual([{ start: 0, end: 2, bold: true }]);
    // With only a caret there is nothing selected to have been replaced.
    expect(followed(selected(bold, 1, 1), 'aab cd', { anchor: 2, focus: 2 }, 'typing').runs).toEqual([{ start: 0, end: 2, bold: true }]);
    // Words that begin as the old did and end otherwise: more than what was selected has changed, and the draft holds the words it is told.
    const inside = selected(startDraft('abcd', [{ start: 0, end: 1, bold: true }]), 1, 3);
    expect(followed(inside, 'aXe', { anchor: 2, focus: 2 }, 'other')).toMatchObject({ words: 'aXe', runs: [{ start: 0, end: 1, bold: true }] });
    // Words shorter than what stood before the selection and after it together: letters outside it went too. "ab" begins
    // with what "abab" has before its third letter and ends with what it has after, and is not those with nothing between.
    const third = selected(startDraft('abab', [{ start: 2, end: 4, bold: true }]), 2, 3);
    expect(followed(third, 'ab', { anchor: 1, focus: 1 }, 'deleting')).toMatchObject({ words: 'ab', runs: [{ start: 1, end: 2, bold: true }] });
  });

  it('holds exactly the words it is told the box holds, whatever they are, even half a character alone', () => {
    const HALVES = ['a', 'b', '\uD83D', '\uDE42', '\uD83C', '\uDE00', '\n'];
    for (let seed = 1; seed <= 300; seed++) {
      const next = numbersFrom(seed);
      const some = (): string => Array.from({ length: Math.floor(next() * 7) }, () => HALVES[Math.floor(next() * HALVES.length)]!).join('');
      let draft = startDraft(some());
      for (let step = 0; step < 20; step++) {
        const words = some();
        const caret = Math.floor(next() * (words.length + 1));
        draft = followed(draft, words, { anchor: caret, focus: caret }, 'typing');
        expect(draft.words, `seed ${seed}, step ${step}`).toBe(words);
      }
    }
  });
});

describe('the kind of a change, from what the browser calls it', () => {
  it('is typing for letters and line breaks, deleting for the keys that delete a character, deleting more for those that delete a word or a line, and other for all else', () => {
    for (const name of ['insertText', 'insertLineBreak', 'insertParagraph']) expect(editKindOf(name), name).toBe('typing');
    for (const name of ['deleteContentBackward', 'deleteContentForward']) expect(editKindOf(name), name).toBe('deleting');
    for (const name of ['deleteWordBackward', 'deleteWordForward', 'deleteSoftLineBackward', 'deleteSoftLineForward', 'deleteHardLineBackward', 'deleteHardLineForward']) {
      expect(editKindOf(name), name).toBe('deletingMore');
    }
    for (const name of ['insertFromPaste', 'insertFromDrop', 'deleteByCut', 'deleteByDrag', 'insertReplacementText', 'insertCompositionText', 'historyUndo', '', 'somethingNew']) expect(editKindOf(name), name).toBe('other');
  });
});

/** The marks of each place in a draft's words, one entry for each, written out so that two can be compared: `{"sub":true}` for a letter below the line. */
/** The web address each place in a draft's words opens, one entry for each, and `null` for a letter in no link. */
function linksOf(draft: TextDraft): Array<string | null> {
  return piecesOf(draft.words, draft.runs).flatMap(({ text, marks }) => Array.from({ length: text.length }, () => marks.link ?? null));
}

/** The color each place in a draft's words has of its own, one entry for each, and `null` for a letter with none. */
function colorsOf(draft: TextDraft): Array<string | null> {
  return piecesOf(draft.words, draft.runs).flatMap(({ text, marks }) => Array.from({ length: text.length }, () => marks.color ?? null));
}

function lettersOf(draft: TextDraft): string[] {
  return piecesOf(draft.words, draft.runs).flatMap(({ text, marks }) => {
    const named = JSON.stringify(Object.fromEntries(TEXT_MARKS.filter((mark) => hasMark(marks, mark)).map((mark) => [mark, true])));
    return Array.from({ length: text.length }, () => named);
  });
}

describe('any run of changes to a draft', () => {
  const ADDRESSES = ['https://example.com/heat', 'https://example.org/light', 'http://example.net/sound?of=it#here'];
  const PIECES = ['a', 'b', ' ', '\n', 'é', 'e\u0301', '🙂', '🙃', '😀', '🇫🇷', 'か', 'word'];
  const COLORS = ['#c0392b', '#1e7b34', '#C0392B'];
  const BOX_COLOR = '#1c2530';
  const KINDS: readonly EditKind[] = ['typing', 'typing', 'typing', 'deleting', 'deleting', 'deletingMore', 'composed', 'other'];

  it('leaves the words a plain list of characters would have, offsets that split no character, and an undo and redo that agree', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const next = numbersFrom(seed);
      const upTo = (count: number): number => Math.floor(next() * count);
      /** The same words, kept as a plain list of whole characters. */
      let plain: string[] = Array.from(PIECES[upTo(PIECES.length)]!.repeat(upTo(3)));
      // Some of the words it begins with are marked, in a list that is read as any list in a file is.
      const begunWith = plain.join('');
      const first = startDraft(begunWith, runsIn(begunWith, [{ start: upTo(3), end: 1 + upTo(begunWith.length + 1), bold: true }, { start: upTo(4), end: upTo(begunWith.length + 2), shift: 'sub' }, { start: upTo(3), end: upTo(begunWith.length + 2), link: ADDRESSES[0] }, { start: upTo(4), end: upTo(begunWith.length + 2), color: COLORS[0] }]));
      let draft = first;
      /** Every state the words have been in, to see that Undo only ever goes back to one of them, in order. */
      const been: string[] = [draft.words];

      for (let step = 0; step < 60; step++) {
        const what = upTo(14);
        const note = `seed ${seed}, step ${step}`;
        if (what < 6) {
          // A change: some characters replaced by others, given in whole characters or told to the draft as the box's new words.
          const from = upTo(plain.length + 1);
          const to = Math.min(plain.length, from + upTo(3));
          const kind = KINDS[upTo(KINDS.length)]!;
          const put = kind === 'deleting' || kind === 'deletingMore' ? [] : Array.from(PIECES[upTo(PIECES.length)]!);
          const start = plain.slice(0, from).join('').length;
          const end = plain.slice(0, to).join('').length;
          plain = [...plain.slice(0, from), ...put, ...plain.slice(to)];
          const wordsBefore = draft.words;
          const words = plain.join('');
          const caret = start + put.join('').length;
          const marksBefore = lettersOf(draft);
          const linksBefore = linksOf(draft);
          const colorsBefore = colorsOf(draft);
          const direct = upTo(2) === 0;
          if (!direct && end > start && words !== wordsBefore && upTo(2) === 0) {
            // With the words to be replaced selected first, as the browser has them before it types over them, being told
            // only the new words is being told the change itself, whatever letters the old and the new share.
            const over = selected(draft, upTo(2) === 0 ? start : end, start + end - (upTo(2) === 0 ? start : end));
            const [from, to] = [Math.min(over.selection.anchor, over.selection.focus), Math.max(over.selection.anchor, over.selection.focus)];
            if (from === start && to === end) expect(followed(over, words, { anchor: caret, focus: caret }, kind), note).toEqual(replaced(over, start, end, put.join(''), kind));
          }
          draft = direct ? replaced(draft, start, end, put.join(''), kind) : followed(draft, words, { anchor: caret, focus: caret }, kind);
          expect(draft.words, note).toBe(words);
          // Told the change itself, every letter outside it is marked as it was, and what was put in is marked alike throughout.
          // Told only the words, the draft may take another change that gives them, among letters that are the same.
          if (direct) {
            const now = lettersOf(draft);
            expect(now.slice(0, start), note).toEqual(marksBefore.slice(0, start));
            expect(now.slice(caret), note).toEqual(marksBefore.slice(end));
            expect(new Set(now.slice(start, caret)).size, note).toBeLessThanOrEqual(1);
            // The same of links. And what was put in is in a link only by where it was put: the one every letter it
            // replaced was in, or with none replaced, the one the letters on both sides of it are in. Whatever was set
            // for what is typed next, and whether it was typed, pasted or composed.
            const links = linksOf(draft);
            expect([links.slice(0, start), links.slice(caret)], note).toEqual([linksBefore.slice(0, start), linksBefore.slice(end)]);
            const around = end > start ? linksBefore.slice(start, end) : start > 0 && start < linksBefore.length ? linksBefore.slice(start - 1, start + 1) : [null];
            const inLink = around.every((each) => each === around[0]) ? around[0]! : null;
            expect(links.slice(start, caret), note).toEqual(Array.from({ length: caret - start }, () => inLink));
            // And of colors: every letter outside keeps its own, and what was put in is one color throughout.
            const colors = colorsOf(draft);
            expect([colors.slice(0, start), colors.slice(caret)], note).toEqual([colorsBefore.slice(0, start), colorsBefore.slice(end)]);
            expect(new Set(colors.slice(start, caret)).size, note).toBeLessThanOrEqual(1);
          }
          if (been.at(-1) !== words) been.push(words);
          // A change that changed something leaves nothing to redo.
          if (words !== wordsBefore) expect(redone(draft), note).toBe(draft);
        } else if (what < 7) {
          // The selection moved, to anywhere, the middle of a character included.
          draft = selected(draft, upTo(draft.words.length + 2) - 1, upTo(draft.words.length + 2) - 1);
        } else if (what < 8) {
          // A mark pressed. Over words selected it changes those letters and no others, and all of them alike, as one step that Undo takes back whole.
          const mark = TEXT_MARKS[upTo(TEXT_MARKS.length)]!;
          const [from, to] = [Math.min(draft.selection.anchor, draft.selection.focus), Math.max(draft.selection.anchor, draft.selection.focus)];
          const pressed = marked(draft, mark);
          expect(pressed.words, note).toBe(draft.words);
          expect(pressed.selection, note).toEqual(draft.selection);
          const [was, now] = [lettersOf(draft), lettersOf(pressed)];
          expect([now.slice(0, from), now.slice(to)], note).toEqual([was.slice(0, from), was.slice(to)]);
          if (to > from) {
            const had = was.slice(from, to).every((letter) => letter.includes(`"${mark}"`));
            expect(now.slice(from, to).every((letter) => letter.includes(`"${mark}"`) !== had), note).toBe(true);
            expect(lettersOf(undone(pressed)), note).toEqual(was);
            expect(undone(pressed).undoable, note).toEqual(draft.undoable);
          } else {
            expect(pressed.undoable, note).toBe(draft.undoable);
            expect(hasMark(marksOf(pressed), mark), note).toBe(!hasMark(marksOf(draft), mark));
          }
          draft = pressed;
        } else if (what < 10) {
          // A link given by its control, one of several addresses, or taken off. Over words selected it is on exactly those, or off
          // exactly those. With a caret it is the whole link the caret is in that changes, and nothing if it is in none.
          const address = upTo(3) === 0 ? null : ADDRESSES[upTo(ADDRESSES.length)]!;
          const [from, to] = [Math.min(draft.selection.anchor, draft.selection.focus), Math.max(draft.selection.anchor, draft.selection.focus)];
          const was = linksOf(draft);
          const inside = from > 0 && from < was.length && was[from - 1] === was[from] ? was[from]! : null;
          let [first, last] = [from, to];
          if (to === from && inside !== null) {
            while (first > 0 && was[first - 1] === inside) first--;
            while (last < was.length && was[last] === inside) last++;
          }
          const given = linked(draft, address);
          expect(given.words, note).toBe(draft.words);
          expect(given.selection, note).toEqual(draft.selection);
          expect(lettersOf(given), note).toEqual(lettersOf(draft));
          expect(linksOf(given), note).toEqual(was.map((each, at) => (at >= first && at < last ? address : each)));
          expect(linkOf(given)?.address ?? null, note).toBe(to > from || inside !== null ? address : null);
          if (was.slice(first, last).some((each) => each !== address)) {
            // A step of its own, which Undo takes back whole and Redo puts on again.
            expect(given.undoable, note).toHaveLength(draft.undoable.length + 1);
            expect(linksOf(undone(given)), note).toEqual(was);
            expect(undone(given).undoable, note).toEqual(draft.undoable);
            expect(redone(undone(given)).runs, note).toEqual(given.runs);
          } else {
            expect(given, note).toBe(draft);
          }
          draft = given;
        } else if (what >= 12) {
          // A color picked. Over words selected it is on exactly those, in place of what each had, as one step that Undo takes
          // back whole. With a caret no word changes, and it is the color of what is typed next.
          const color = COLORS[upTo(COLORS.length)]!;
          const [from, to] = [Math.min(draft.selection.anchor, draft.selection.focus), Math.max(draft.selection.anchor, draft.selection.focus)];
          const was = colorsOf(draft);
          const picked = colored(draft, color);
          expect(picked.words, note).toBe(draft.words);
          expect(picked.selection, note).toEqual(draft.selection);
          expect([lettersOf(picked), linksOf(picked)], note).toEqual([lettersOf(draft), linksOf(draft)]);
          expect(colorsOf(picked), note).toEqual(was.map((each, at) => (at >= from && at < to ? color : each)));
          expect(colorOf(picked, BOX_COLOR), note).toBe(color);
          if (to === from) {
            expect(picked.undoable, note).toBe(draft.undoable);
            expect(picked.runs, note).toBe(draft.runs);
            expect(colorsOf(type(picked, 'x'))[from], note).toBe(color);
          } else if (was.slice(from, to).some((each) => each !== color)) {
            expect(picked.undoable, note).toHaveLength(draft.undoable.length + 1);
            expect(colorsOf(undone(picked)), note).toEqual(was);
            expect(undone(picked).undoable, note).toEqual(draft.undoable);
            expect(redone(undone(picked)).runs, note).toEqual(picked.runs);
          } else {
            expect(picked, note).toBe(draft);
          }
          draft = picked;
        } else {
          // Undo and then redo come back to the same words, the same steps, and the selection the last change left.
          const back = undone(draft);
          if (back !== draft) {
            const again = redone(back);
            expect(again.words, note).toBe(draft.words);
            expect(again.undoable, note).toEqual(draft.undoable);
            expect(again.redoable, note).toEqual(draft.redoable);
            expect(again.selection, note).toEqual(draft.undoable.at(-1)!.after.selection);
            expect(again.runs, note).toEqual(draft.runs);
            expect(been, note).toContain(back.words);
          }
          if (what === 11) {
            draft = back;
            plain = Array.from(draft.words);
            if (been.at(-1) !== draft.words) been.push(draft.words);
          }
        }
        expect(isWhole(draft.words, draft.selection.anchor), note).toBe(true);
        expect(isWhole(draft.words, draft.selection.focus), note).toBe(true);
        // The marks are always a list as the app writes one: reading it as a file's list is read changes nothing.
        expect(runsIn(draft.words, draft.runs), note).toEqual(draft.runs);
        // And nothing set for what is typed next is ever a link.
        expect(Object.keys(draft.typing ?? {}), note).not.toContain('link');
        for (const { before, after } of [...draft.undoable, ...draft.redoable]) {
          for (const moment of [before, after]) {
            expect(isWhole(moment.words, moment.selection.anchor), note).toBe(true);
            expect(isWhole(moment.words, moment.selection.focus), note).toBe(true);
          }
        }
      }

      // Undo, pressed until it does nothing, goes back through words the box did hold, to those it began with.
      let now = draft;
      let presses = 0;
      for (; now.undoable.length > 0; presses++) {
        now = undone(now);
        expect(been, `seed ${seed}`).toContain(now.words);
      }
      expect(now.words, `seed ${seed}`).toBe(first.words);
      expect(now.runs, `seed ${seed}`).toEqual(first.runs);
      // And Redo, pressed as many times, comes back to where Undo began.
      for (; presses > 0; presses--) now = redone(now);
      expect(now.words, `seed ${seed}`).toBe(draft.words);
      expect(now.runs, `seed ${seed}`).toEqual(draft.runs);
      expect(now.selection, `seed ${seed}`).toEqual(draft.undoable.at(-1)?.after.selection ?? draft.selection);
    }
    // Twelve thousand steps, each with its checks: under two seconds alone, and over the usual five when the
    // render tests are running beside them. A limit, not a wait: the test ends when its last check does.
  }, 30_000);
});
