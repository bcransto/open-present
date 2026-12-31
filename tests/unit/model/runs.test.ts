import { describe, expect, it } from 'vitest';
import type { TextMarks, TextRun } from '../../../src/format';
import { TEXT_MARKS, hasMark, isMarkedOver, marksAt, marksToggled, marksTyped, piecesOf, runsIn, runsOf, runsMarked, runsReplaced, runsSettled, runsToggled, runsWith, sameRuns } from '../../../src/model/runs';
import type { TextMark } from '../../../src/model/runs';
import { numbersFrom } from '../../helpers/numbers';

const bold = (start: number, end: number): TextRun => ({ start, end, bold: true });
const italic = (start: number, end: number): TextRun => ({ start, end, italic: true });

describe('the marks of a text box, as they are read from a file', () => {
  it('are none for a box with no such field, and for a field that is no list', () => {
    expect(runsIn('Heat rises', undefined)).toEqual([]);
    expect(runsIn('Heat rises', 'bold')).toEqual([]);
    expect(runsOf({ text: 'Heat rises' })).toEqual([]);
  });

  it('are as the file gives them when it gives them as the app writes them', () => {
    const written: TextRun[] = [bold(0, 4), { start: 4, end: 5, bold: true, italic: true }, { start: 7, end: 9, underline: true, shift: 'sub' }, { start: 9, end: 10, shift: 'super' }];
    expect(runsIn('Heat rises', written)).toEqual(written);
    expect(runsOf({ text: 'Heat rises', runs: written })).toEqual(written);
  });

  it('are put in order', () => {
    expect(runsIn('Heat rises', [italic(5, 10), bold(0, 4)])).toEqual([bold(0, 4), italic(5, 10)]);
  });

  it('stop at the end of the words, and a stretch wholly past it is dropped', () => {
    expect(runsIn('Heat', [bold(2, 400), italic(4, 9), italic(60, 70)])).toEqual([bold(2, 4)]);
  });

  it('leave out a stretch that is empty or backwards, and one with no mark', () => {
    expect(runsIn('Heat rises', [bold(3, 3), bold(6, 2), { start: 0, end: 4 }, italic(5, 6)])).toEqual([italic(5, 6)]);
  });

  it('take a mark given as false to be a mark not given', () => {
    expect(runsIn('Heat rises', [{ start: 0, end: 4, bold: true, italic: false }, { start: 5, end: 8, underline: false }])).toEqual([bold(0, 4)]);
  });

  it('keep a key that is not known whatever it is given as, `false` too, since what `false` means of it is not known', () => {
    expect(runsIn('Heat rises', [{ start: 0, end: 4, later: false }])).toEqual([{ start: 0, end: 4, later: false }]);
    expect(runsIn('Heat rises', [{ start: 0, end: 4, bold: true, later: null }])).toEqual([{ start: 0, end: 4, bold: true, later: null }]);
  });

  it('keep a key that is not known whatever it is named, the name every object has for what it is made from among them', () => {
    // Read from a file, the key is the stretch's own, as any key is.
    const given = '[{"start":0,"end":4,"__proto__":true},{"start":2,"end":6,"bold":true}]';
    const kept = '[{"start":0,"end":2,"__proto__":true},{"start":2,"end":4,"bold":true,"__proto__":true},{"start":4,"end":6,"bold":true}]';
    expect(JSON.stringify(runsIn('Heat rises', JSON.parse(given)))).toBe(kept);
    // And it stays on its letters as any mark does, when the words change and when a mark is put on them.
    const one = runsIn('Heat rises', JSON.parse('[{"start":0,"end":4,"__proto__":true}]'));
    expect(JSON.stringify(runsReplaced(one, 4, 4, 1))).toBe('[{"start":0,"end":5,"__proto__":true}]');
    expect(JSON.stringify(runsMarked(one, 0, 4, 'italic', true))).toBe('[{"start":0,"end":4,"italic":true,"__proto__":true}]');
    expect(JSON.stringify(runsWith(one, 4, { bold: true }))).toBe('[{"start":0,"end":4,"bold":true,"__proto__":true}]');
    expect(JSON.stringify(marksAt(one, 0, 4))).toBe('{"__proto__":true}');
  });

  it('make one of neighbours that touch and are marked the same', () => {
    expect(runsIn('Heat rises', [bold(0, 2), bold(2, 4), bold(5, 7)])).toEqual([bold(0, 4), bold(5, 7)]);
  });

  it('give a letter under two stretches the marks of both, and of two that set it below and above the line, the later in the list', () => {
    expect(runsIn('Heat rises', [bold(0, 6), italic(4, 10)])).toEqual([bold(0, 4), { start: 4, end: 6, bold: true, italic: true }, italic(6, 10)]);
    expect(runsIn('Heat rises', [{ start: 0, end: 6, shift: 'sub' }, { start: 4, end: 10, shift: 'super' }])).toEqual([{ start: 0, end: 4, shift: 'sub' }, { start: 4, end: 10, shift: 'super' }]);
    // A later stretch that says false of a mark does not take it off an earlier one.
    expect(runsIn('Heat rises', [bold(0, 6), { start: 2, end: 4, bold: false, italic: true }])).toEqual([bold(0, 2), { start: 2, end: 4, bold: true, italic: true }, bold(4, 6)]);
  });

  it('move an end that is between the two halves of a character to after the character', () => {
    // The face is two units, at 1 and 2.
    expect(runsIn('a🙂b', [bold(0, 2)])).toEqual([bold(0, 3)]);
    expect(runsIn('a🙂b', [bold(2, 4)])).toEqual([bold(3, 4)]);
    expect(runsIn('a🙂b', [bold(2, 3)])).toEqual([]);
  });

  it('keep a key that is not known with the letters it is on, and do not join it to letters without it', () => {
    const glow = { colour: '#ff0000' };
    expect(runsIn('Heat rises', [{ start: 0, end: 4, bold: true, glow }, bold(4, 6)])).toEqual([{ start: 0, end: 4, bold: true, glow }, bold(4, 6)]);
    expect(runsIn('Heat rises', [{ start: 0, end: 4, glow }])).toEqual([{ start: 0, end: 4, glow }]);
    expect(runsIn('Heat rises', [{ start: 0, end: 2, glow }, { start: 2, end: 4, glow: { colour: '#ff0000' } }])).toEqual([{ start: 0, end: 4, glow }]);
  });

  it('leave out what is not a stretch at all', () => {
    expect(runsIn('Heat rises', [null, 'bold', { start: 'a', end: 4, bold: true }, { start: 0.5, end: 4, bold: true }, bold(5, 6)])).toEqual([bold(5, 6)]);
  });
});

describe('the marks, when words are taken out and others put in their place', () => {
  it('move along with the letters after the change', () => {
    expect(runsReplaced([bold(5, 10)], 0, 0, 3)).toEqual([bold(8, 13)]);
    expect(runsReplaced([bold(5, 10)], 0, 2, 0)).toEqual([bold(3, 8)]);
  });

  it('are left alone by a change after them', () => {
    expect(runsReplaced([bold(0, 4)], 6, 8, 5)).toEqual([bold(0, 4)]);
  });

  it('shrink where letters are taken out of them, and are gone when all are', () => {
    expect(runsReplaced([bold(2, 8)], 4, 6, 0)).toEqual([bold(2, 6)]);
    expect(runsReplaced([bold(2, 8)], 0, 4, 0)).toEqual([bold(0, 4)]);
    expect(runsReplaced([bold(2, 8)], 6, 10, 0)).toEqual([bold(2, 6)]);
    expect(runsReplaced([bold(2, 8), italic(8, 9)], 2, 8, 0)).toEqual([italic(2, 3)]);
  });

  it('give letters typed at a caret the marks of the letter before them', () => {
    expect(runsReplaced([bold(0, 4)], 4, 4, 2)).toEqual([bold(0, 6)]);
    expect(runsReplaced([bold(0, 4)], 2, 2, 2)).toEqual([bold(0, 6)]);
    expect(runsReplaced([bold(2, 4)], 2, 2, 3)).toEqual([bold(5, 7)]);
    expect(runsReplaced([bold(0, 4), italic(4, 8)], 4, 4, 1)).toEqual([bold(0, 5), italic(5, 9)]);
  });

  it('give letters typed at the very start the marks of the first letter', () => {
    expect(runsReplaced([bold(0, 4)], 0, 0, 2)).toEqual([bold(0, 6)]);
    expect(runsReplaced([bold(1, 4)], 0, 0, 2)).toEqual([bold(3, 6)]);
    expect(runsReplaced([], 0, 0, 2)).toEqual([]);
  });

  it('give letters put in place of others the marks of the first letter they replace', () => {
    // A bold word typed over stays bold, and a plain one after a bold one stays plain.
    expect(runsReplaced([bold(5, 10)], 5, 10, 3)).toEqual([bold(5, 8)]);
    expect(runsReplaced([bold(0, 5)], 5, 10, 3)).toEqual([bold(0, 5)]);
    expect(runsReplaced([bold(0, 4), italic(4, 8)], 2, 6, 1)).toEqual([bold(0, 3), italic(3, 5)]);
    expect(runsReplaced([bold(0, 4)], 0, 4, 1)).toEqual([bold(0, 1)]);
  });

  it('give them the marks they are told to instead, when told', () => {
    expect(runsReplaced([bold(0, 4)], 4, 4, 2, {})).toEqual([bold(0, 4)]);
    expect(runsReplaced([bold(0, 4)], 2, 2, 2, { italic: true })).toEqual([bold(0, 2), italic(2, 4), bold(4, 6)]);
    expect(runsReplaced([], 3, 3, 1, { shift: 'sub' })).toEqual([{ start: 3, end: 4, shift: 'sub' }]);
  });

  it('say what marks that is', () => {
    const runs = [bold(0, 4), italic(6, 8)];
    expect(marksTyped(runs, 4, 4)).toEqual({ bold: true });
    expect(marksTyped(runs, 5, 5)).toEqual({});
    expect(marksTyped(runs, 0, 0)).toEqual({ bold: true });
    expect(marksTyped(runs, 6, 8)).toEqual({ italic: true });
    expect(marksTyped(runs, 4, 7)).toEqual({});
  });
});

describe('a mark turned on or off over some of the words', () => {
  it('is put on where any letter of them lacks it, and taken off where every letter has it', () => {
    expect(runsToggled([], 2, 6, 'bold')).toEqual([bold(2, 6)]);
    expect(runsToggled([bold(2, 4)], 2, 6, 'bold')).toEqual([bold(2, 6)]);
    expect(runsToggled([bold(0, 8)], 2, 6, 'bold')).toEqual([bold(0, 2), bold(6, 8)]);
    expect(runsToggled([bold(2, 6)], 2, 6, 'bold')).toEqual([]);
  });

  it('leaves the other marks of those letters as they were', () => {
    expect(runsToggled([italic(0, 8)], 2, 6, 'bold')).toEqual([italic(0, 2), { start: 2, end: 6, bold: true, italic: true }, italic(6, 8)]);
    expect(runsToggled([{ start: 0, end: 8, bold: true, italic: true }], 2, 6, 'bold')).toEqual([{ start: 0, end: 2, bold: true, italic: true }, italic(2, 6), { start: 6, end: 8, bold: true, italic: true }]);
  });

  it('does nothing over no letters', () => {
    const runs = [bold(0, 4)];
    expect(runsToggled(runs, 3, 3, 'italic')).toBe(runs);
  });

  it('below the line takes letters off above it, and above takes them off below: no letter is both', () => {
    expect(runsToggled([{ start: 0, end: 4, shift: 'super' }], 0, 4, 'sub')).toEqual([{ start: 0, end: 4, shift: 'sub' }]);
    expect(runsToggled([{ start: 0, end: 4, shift: 'sub' }], 0, 4, 'super')).toEqual([{ start: 0, end: 4, shift: 'super' }]);
    expect(runsToggled([{ start: 0, end: 4, shift: 'sub' }], 0, 4, 'sub')).toEqual([]);
    // Some of them above the line and some on it: all go below.
    expect(runsToggled([{ start: 0, end: 2, shift: 'super' }], 0, 4, 'sub')).toEqual([{ start: 0, end: 4, shift: 'sub' }]);
  });

  it('says of some marks whether a mark is among them, and gives them with it turned the other way', () => {
    expect(hasMark({ bold: true }, 'bold')).toBe(true);
    expect(hasMark({ bold: true }, 'italic')).toBe(false);
    expect(hasMark({ shift: 'sub' }, 'sub')).toBe(true);
    expect(hasMark({ shift: 'sub' }, 'super')).toBe(false);
    expect(marksToggled({ bold: true }, 'italic')).toEqual({ bold: true, italic: true });
    expect(marksToggled({ bold: true }, 'bold')).toEqual({});
    expect(marksToggled({ shift: 'sub', bold: true }, 'super')).toEqual({ bold: true, shift: 'super' });
    expect(marksToggled({ shift: 'sub' }, 'sub')).toEqual({});
  });
});

describe('the marks at a place in the words, which the buttons show', () => {
  const runs: TextRun[] = [{ start: 0, end: 4, bold: true, italic: true }, bold(4, 6), { start: 8, end: 10, shift: 'sub' }];

  it('are, at a caret, those a letter typed there would take', () => {
    expect(marksAt(runs, 4, 4)).toEqual({ bold: true, italic: true });
    expect(marksAt(runs, 5, 5)).toEqual({ bold: true });
    expect(marksAt(runs, 7, 7)).toEqual({});
    expect(marksAt(runs, 0, 0)).toEqual({ bold: true, italic: true });
  });

  it('are, over some letters, those that every one of them has', () => {
    expect(marksAt(runs, 0, 6)).toEqual({ bold: true });
    expect(marksAt(runs, 1, 3)).toEqual({ bold: true, italic: true });
    expect(marksAt(runs, 4, 7)).toEqual({});
    expect(marksAt(runs, 8, 10)).toEqual({ shift: 'sub' });
    expect(marksAt([{ start: 0, end: 2, shift: 'sub' }, { start: 2, end: 4, shift: 'super' }], 0, 4)).toEqual({});
  });
});

describe('the marks of a whole box', () => {
  it('are laid on every letter of it, over what each has', () => {
    expect(runsWith([italic(2, 4)], 6, { bold: true })).toEqual([bold(0, 2), { start: 2, end: 4, bold: true, italic: true }, bold(4, 6)]);
    expect(runsWith([italic(2, 4)], 6, {})).toEqual([italic(2, 4)]);
    expect(runsWith([], 0, { bold: true })).toEqual([]);
  });

  it('are put on every letter of a stretch, or taken off every one, whatever each had', () => {
    expect(runsMarked([bold(0, 2), { start: 2, end: 4, bold: true, italic: true }, italic(4, 6)], 0, 6, 'bold', false)).toEqual([italic(2, 6)]);
    expect(runsMarked([bold(0, 2)], 1, 4, 'bold', true)).toEqual([bold(0, 4)]);
    expect(runsMarked([{ start: 0, end: 2, shift: 'sub' }], 0, 2, 'sub', false)).toEqual([]);
    expect(isMarkedOver([bold(0, 2), { start: 2, end: 4, bold: true, italic: true }], 0, 4, 'bold')).toBe(true);
    expect(isMarkedOver([bold(0, 2), { start: 2, end: 4, bold: true, italic: true }], 0, 4, 'italic')).toBe(false);
    expect(isMarkedOver([bold(0, 2)], 1, 1, 'bold')).toBe(false);
  });

  it('are the box’s own where every letter is bold or every letter italic, and the words’ otherwise', () => {
    expect(runsSettled([bold(0, 6)], 6)).toEqual({ bold: true, italic: false, runs: [] });
    expect(runsSettled([{ start: 0, end: 4, bold: true, italic: true }, bold(4, 6)], 6)).toEqual({ bold: true, italic: false, runs: [italic(0, 4)] });
    expect(runsSettled([bold(0, 5)], 6)).toEqual({ bold: false, italic: false, runs: [bold(0, 5)] });
    expect(runsSettled([{ start: 0, end: 6, bold: true, italic: true, underline: true }], 6)).toEqual({ bold: true, italic: true, runs: [{ start: 0, end: 6, underline: true }] });
    // A box with no words has no letter to be bold.
    expect(runsSettled([], 0)).toEqual({ bold: false, italic: false, runs: [] });
  });
});

describe('the words of a box in pieces, each marked one way, to be drawn', () => {
  it('are the marked stretches and the words between them, in order', () => {
    expect(piecesOf('Heat rises', [bold(0, 4), italic(7, 9)])).toEqual([
      { text: 'Heat', marks: { bold: true } },
      { text: ' ri', marks: {} },
      { text: 'se', marks: { italic: true } },
      { text: 's', marks: {} },
    ]);
    expect(piecesOf('Heat', [])).toEqual([{ text: 'Heat', marks: {} }]);
    expect(piecesOf('', [])).toEqual([]);
  });
});

describe('two lists of marks', () => {
  it('are the same when they mark the same letters the same way, in whatever order their keys were written', () => {
    expect(sameRuns([{ start: 0, end: 4, bold: true, italic: true }], [{ italic: true, end: 4, bold: true, start: 0 }])).toBe(true);
    expect(sameRuns([bold(0, 4)], [bold(0, 5)])).toBe(false);
    expect(sameRuns([bold(0, 4)], [italic(0, 4)])).toBe(false);
    expect(sameRuns([], [])).toBe(true);
  });
});

/** A mark for each letter: the plain way of keeping them, which the stretches are checked against. */
type Letters = TextMarks[];

const lettersOf = (runs: readonly TextRun[], length: number): Letters =>
  Array.from({ length }, (_, at) => {
    const over = runs.filter((run) => run.start <= at && at < run.end);
    expect(over.length, `letter ${at} is under ${over.length} stretches`).toBeLessThanOrEqual(1);
    const { start: _start, end: _end, ...marks } = over[0] ?? { start: 0, end: 0 };
    return marks;
  });

const plainHas = (marks: TextMarks, mark: TextMark): boolean => (mark === 'sub' || mark === 'super' ? marks.shift === mark : marks[mark] === true);

function plainWith(marks: TextMarks, mark: TextMark, on: boolean): TextMarks {
  const { shift, ...rest } = marks;
  if (mark === 'sub' || mark === 'super') return on ? { ...rest, shift: mark } : rest;
  const { [mark]: _off, ...others } = marks;
  return on ? { ...others, [mark]: true } : others;
}

/** What the app writes, and nothing else: see `TextObject.runs`. */
function expectNormal(runs: readonly TextRun[], words: string, note: string): void {
  let last: TextRun | null = null;
  for (const run of runs) {
    const { start, end, ...marks } = run;
    expect(start, note).toBeGreaterThanOrEqual(last?.end ?? 0);
    expect(end, note).toBeGreaterThan(start);
    expect(end, note).toBeLessThanOrEqual(words.length);
    expect(Object.keys(marks).length, note).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(marks)) expect(key === 'shift' ? ['sub', 'super'] : [true], note).toContain(value);
    for (const edge of [start, end]) expect(/[\uD800-\uDBFF]/.test(words[edge - 1] ?? '') && /[\uDC00-\uDFFF]/.test(words[edge] ?? ''), `${note}: ${edge} splits a character`).toBe(false);
    if (last && last.end === start) {
      const { start: _start, end: _end, ...before } = last;
      expect(before, `${note}: neighbours marked alike`).not.toEqual(marks);
    }
    last = run;
  }
}

describe('any run of changes to the words and their marks', () => {
  const PIECES = ['a', 'b', ' ', '\n', 'é', 'e\u0301', '🙂', '🙃', '🇫🇷', 'か', 'word'];

  it('leaves the marks a list of them kept letter by letter would have, written as the app writes them', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const next = numbersFrom(seed);
      const upTo = (count: number): number => Math.floor(next() * count);
      /** The words as whole characters, and the marks of each unit of them. */
      let plain: string[] = [];
      let letters: Letters = [];
      let runs: TextRun[] = [];

      for (let step = 0; step < 80; step++) {
        const note = `seed ${seed}, step ${step}`;
        const from = upTo(plain.length + 1);
        const to = Math.min(plain.length, from + upTo(4));
        const start = plain.slice(0, from).join('').length;
        const end = plain.slice(0, to).join('').length;
        if (upTo(5) < 3) {
          const put = upTo(4) === 0 ? '' : PIECES[upTo(PIECES.length)]!;
          const told = upTo(4) === 0 ? ([{}, { bold: true }, { shift: 'sub' }, { italic: true, underline: true }] satisfies TextMarks[])[upTo(4)]! : undefined;
          const taken = told ?? (end > start ? letters[start]! : start > 0 ? letters[start - 1]! : (letters[0] ?? {}));
          letters = [...letters.slice(0, start), ...Array.from({ length: put.length }, () => taken), ...letters.slice(end)];
          plain = [...plain.slice(0, from), ...Array.from(put), ...plain.slice(to)];
          runs = runsReplaced(runs, start, end, put.length, told);
        } else {
          const mark = TEXT_MARKS[upTo(TEXT_MARKS.length)]!;
          const on = letters.slice(start, end).some((marks) => !plainHas(marks, mark));
          letters = letters.map((marks, at) => (at >= start && at < end ? plainWith(marks, mark, on) : marks));
          runs = [...runsToggled(runs, start, end, mark)];
          // What the buttons then show of those letters is what every one of them has.
          if (end > start) expect(marksAt(runs, start, end), note).toEqual(Object.fromEntries(Object.entries(letters[start]!).filter(([key, value]) => letters.slice(start, end).every((marks) => marks[key] === value))));
        }
        const words = plain.join('');
        expectNormal(runs, words, note);
        expect(lettersOf(runs, words.length), note).toEqual(letters);
        // Read as a file's would be, they are what they were: what the app writes is what it reads.
        expect(runsIn(words, runs), note).toEqual(runs);
      }
    }
    // Many thousands of checks, which take seconds when the render tests are running beside them.
  }, 30_000);

  it('reads stretches given any way as the marks a list kept letter by letter would have, each laid over those before it', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const next = numbersFrom(seed);
      const upTo = (count: number): number => Math.floor(next() * count);
      const words = Array.from({ length: upTo(8) }, () => PIECES[upTo(PIECES.length)]!).join('');
      const given: TextRun[] = Array.from({ length: upTo(6) }, () => ({
        start: upTo(words.length + 3),
        end: upTo(words.length + 6),
        ...([{ bold: true }, { italic: true }, { bold: false, underline: true }, { shift: 'sub' }, { shift: 'super', bold: true }, {}] satisfies TextMarks[])[upTo(6)]!,
      }));
      const isSecondHalf = (at: number): boolean => /[\uD800-\uDBFF]/.test(words[at - 1] ?? '') && /[\uDC00-\uDFFF]/.test(words[at] ?? '');
      const letters: Letters = Array.from({ length: words.length }, () => ({}));
      for (const { start, end, ...marks } of given) {
        const set = Object.fromEntries(Object.entries(marks).filter(([, value]) => value !== false));
        for (let at = start; at < Math.min(end, words.length); at++) letters[at] = { ...letters[at], ...set };
      }
      // A character of two units is marked as its first unit is.
      for (let at = 1; at < words.length; at++) if (isSecondHalf(at)) letters[at] = letters[at - 1]!;
      const runs = runsIn(words, given);
      expectNormal(runs, words, `seed ${seed}`);
      expect(lettersOf(runs, words.length), `seed ${seed}`).toEqual(letters);
    }
  });
});
