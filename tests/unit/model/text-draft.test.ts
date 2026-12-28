import { describe, expect, it } from 'vitest';
import { changeBetween, editKindOf, followed, redone, replaced, selected, startDraft, undone } from '../../../src/model/text-draft';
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

describe('any run of changes to a draft', () => {
  const PIECES = ['a', 'b', ' ', '\n', 'é', 'e\u0301', '🙂', '🙃', '😀', '🇫🇷', 'か', 'word'];
  const KINDS: readonly EditKind[] = ['typing', 'typing', 'typing', 'deleting', 'deleting', 'deletingMore', 'composed', 'other'];

  it('leaves the words a plain list of characters would have, offsets that split no character, and an undo and redo that agree', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const next = numbersFrom(seed);
      const upTo = (count: number): number => Math.floor(next() * count);
      /** The same words, kept as a plain list of whole characters. */
      let plain: string[] = Array.from(PIECES[upTo(PIECES.length)]!.repeat(upTo(3)));
      const first = startDraft(plain.join(''));
      let draft = first;
      /** Every state the words have been in, to see that Undo only ever goes back to one of them, in order. */
      const been: string[] = [draft.words];

      for (let step = 0; step < 60; step++) {
        const what = upTo(10);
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
          draft = upTo(2) === 0 ? replaced(draft, start, end, put.join(''), kind) : followed(draft, words, { anchor: caret, focus: caret }, kind);
          expect(draft.words, note).toBe(words);
          if (been.at(-1) !== words) been.push(words);
          // A change that changed something leaves nothing to redo.
          if (words !== wordsBefore) expect(redone(draft), note).toBe(draft);
        } else if (what < 8) {
          // The selection moved, to anywhere, the middle of a character included.
          draft = selected(draft, upTo(draft.words.length + 2) - 1, upTo(draft.words.length + 2) - 1);
        } else {
          // Undo and then redo come back to the same words, the same steps, and the selection the last change left.
          const back = undone(draft);
          if (back !== draft) {
            const again = redone(back);
            expect(again.words, note).toBe(draft.words);
            expect(again.undoable, note).toEqual(draft.undoable);
            expect(again.redoable, note).toEqual(draft.redoable);
            expect(again.selection, note).toEqual(draft.undoable.at(-1)!.after.selection);
            expect(been, note).toContain(back.words);
          }
          if (what === 9) {
            draft = back;
            plain = Array.from(draft.words);
            if (been.at(-1) !== draft.words) been.push(draft.words);
          }
        }
        expect(isWhole(draft.words, draft.selection.anchor), note).toBe(true);
        expect(isWhole(draft.words, draft.selection.focus), note).toBe(true);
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
      // And Redo, pressed as many times, comes back to where Undo began.
      for (; presses > 0; presses--) now = redone(now);
      expect(now.words, `seed ${seed}`).toBe(draft.words);
      expect(now.selection, `seed ${seed}`).toEqual(draft.undoable.at(-1)?.after.selection ?? draft.selection);
    }
  });
});
