import { describe, expect, it } from 'vitest';
import type { TextMarks, TextRun } from '../../../src/format';
import { TEXT_MARKS, colorAt, colorsMixed, colorDrawn, colorsIn, hasMark, isMarkedOver, linkAt, linksIn, marksAt, marksPending, marksToggled, marksTyped, piecesOf, runsColored, runsIn, runsLinked, runsOf, runsMarked, runsReplaced, runsSettled, runsToggled, runsWith, sameRuns } from '../../../src/model/runs';
import type { TextMark } from '../../../src/model/runs';
import { numbersFrom } from '../../helpers/numbers';

const bold = (start: number, end: number): TextRun => ({ start, end, bold: true });
const italic = (start: number, end: number): TextRun => ({ start, end, italic: true });

const HEAT = 'https://example.com/heat';
const LIGHT = 'https://example.org/light';
const SOUND = 'http://example.net/sound?of=it#here';
const link = (start: number, end: number, address = HEAT): TextRun => ({ start, end, link: address });

const INK = '#1c2530';
const RED = '#c0392b';
const GREEN = '#1e7b34';
const color = (start: number, end: number, value = RED): TextRun => ({ start, end, color: value });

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
    expect(runsSettled([bold(0, 6)], 6, INK)).toEqual({ bold: true, italic: false, color: INK, runs: [] });
    expect(runsSettled([{ start: 0, end: 4, bold: true, italic: true }, bold(4, 6)], 6, INK)).toEqual({ bold: true, italic: false, color: INK, runs: [italic(0, 4)] });
    expect(runsSettled([bold(0, 5)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [bold(0, 5)] });
    expect(runsSettled([{ start: 0, end: 6, bold: true, italic: true, underline: true }], 6, INK)).toEqual({ bold: true, italic: true, color: INK, runs: [{ start: 0, end: 6, underline: true }] });
    // A box with no words has no letter to be bold.
    expect(runsSettled([], 0, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [] });
  });

  it('has for its color the one color every letter of it has of its own, with no stretch that says it again', () => {
    expect(runsSettled([color(0, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: RED, runs: [] });
    expect(runsSettled([color(0, 2), { start: 2, end: 6, bold: true, color: RED }], 6, INK)).toEqual({ bold: false, italic: false, color: RED, runs: [bold(2, 6)] });
    // Written in capitals for some letters and small for others, it is the one color still, as the first letter writes it.
    expect(runsSettled([color(0, 2, '#C0392B'), color(2, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: '#C0392B', runs: [] });
    // Not where a letter has none of its own, or another: then the box keeps its color and the words theirs.
    expect(runsSettled([color(0, 5)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(0, 5)] });
    expect(runsSettled([color(0, 2), color(2, 6, GREEN)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(0, 2), color(2, 6, GREEN)] });
    // Nor where the first letter and the last have the one color and a letter between them has none.
    expect(runsSettled([color(0, 2), color(4, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(0, 2), color(4, 6)] });
    expect(runsSettled([color(0, 2), bold(2, 4), color(4, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(0, 2), bold(2, 4), color(4, 6)] });
    // A box with no words has no letter to have a color.
    expect(runsSettled([], 0, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [] });
  });

  it('has no stretch that gives words the color the box has, which they are drawn in without it', () => {
    expect(runsSettled([color(0, 2, INK), color(4, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [color(4, 6)] });
    expect(runsSettled([{ start: 0, end: 2, bold: true, color: '#1C2530' }], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [bold(0, 2)] });
  });

  it('keeps the color of the box on words that are a web link, which are drawn in the color of a link without it', () => {
    const linked: TextRun = { start: 0, end: 2, link: HEAT, color: INK };
    expect(runsSettled([linked, color(4, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: INK, runs: [linked, color(4, 6)] });
    // And where every letter has come to be one color, a link among them: the box is that color, and the link still says so itself.
    expect(runsSettled([{ start: 0, end: 2, link: HEAT, color: RED }, color(2, 6)], 6, INK)).toEqual({ bold: false, italic: false, color: RED, runs: [{ start: 0, end: 2, link: HEAT, color: RED }] });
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

describe('a web link on some of the words', () => {
  it('is a mark of its stretch, written after the others this version knows and before any it does not', () => {
    const given = [{ start: 0, end: 4, later: 1, link: HEAT, shift: 'sub', underline: true, italic: true, bold: true }];
    expect(JSON.stringify(runsIn('Heat rises', given))).toBe(`[{"start":0,"end":4,"bold":true,"italic":true,"underline":true,"shift":"sub","link":"${HEAT}","later":1}]`);
  });

  it('are listed in order, each once with how far it reaches, whatever other marks part its words', () => {
    const runs = runsIn('Read this page now', [{ start: 0, end: 2, bold: true }, { start: 5, end: 7, link: HEAT }, { start: 7, end: 9, bold: true, link: HEAT }, { start: 9, end: 14, link: LIGHT }, { start: 15, end: 18, link: HEAT }]);
    expect(linksIn(runs)).toEqual([
      { address: HEAT, start: 5, end: 9 },
      { address: LIGHT, start: 9, end: 14 },
      { address: HEAT, start: 15, end: 18 },
    ]);
    expect(linksIn([])).toEqual([]);
    // Each is the link its own letters are in.
    for (const link of linksIn(runs)) expect(linkAt(runs, link.start, link.end)).toEqual(link);
  });

  it('is read as not given when it is not a web address: nothing else is ever drawn as a link or opened', () => {
    for (const bad of ['javascript:alert(1)', 'example.com', '', 7, false, null, { to: HEAT }]) {
      expect(runsIn('Heat rises', [{ start: 0, end: 4, link: bad }]), String(bad)).toEqual([]);
      expect(runsIn('Heat rises', [{ start: 0, end: 4, bold: true, link: bad }]), String(bad)).toEqual([bold(0, 4)]);
    }
  });

  it('is one stretch with a neighbour only when the address is the very same, and every other mark with it', () => {
    expect(runsIn('Heat rises', [link(0, 2), link(2, 4)])).toEqual([link(0, 4)]);
    expect(runsIn('Heat rises', [link(0, 2), link(2, 4, LIGHT)])).toEqual([link(0, 2), link(2, 4, LIGHT)]);
    expect(runsIn('Heat rises', [link(0, 2), link(2, 4, `${HEAT}#`)])).toEqual([link(0, 2), link(2, 4, `${HEAT}#`)]);
    expect(runsIn('Heat rises', [link(0, 2), { start: 2, end: 4, bold: true, link: HEAT }])).toEqual([link(0, 2), { start: 2, end: 4, bold: true, link: HEAT }]);
  });

  it('moves with its words, shrinks with letters taken out of it and is gone when all of them are', () => {
    expect(runsReplaced([link(5, 10)], 0, 0, 3)).toEqual([link(8, 13)]);
    expect(runsReplaced([link(2, 8)], 4, 6, 0)).toEqual([link(2, 6)]);
    expect(runsReplaced([link(2, 8)], 0, 4, 0)).toEqual([link(0, 4)]);
    expect(runsReplaced([link(2, 8)], 2, 8, 0)).toEqual([]);
  });

  it('takes in letters typed inside it', () => {
    expect(runsReplaced([link(2, 8)], 5, 5, 3)).toEqual([link(2, 11)]);
    expect(runsReplaced([link(2, 8)], 3, 3, 1)).toEqual([link(2, 9)]);
    expect(runsReplaced([link(2, 8)], 7, 7, 1)).toEqual([link(2, 9)]);
    // Inside it still where its letters are not all marked alike otherwise.
    expect(runsReplaced([link(2, 5), { start: 5, end: 8, bold: true, link: HEAT }], 5, 5, 1)).toEqual([link(2, 6), { start: 6, end: 9, bold: true, link: HEAT }]);
  });

  it('does not take in letters typed at its very end, which take the other marks of the letter before them and not its link', () => {
    expect(runsReplaced([link(2, 8)], 8, 8, 3)).toEqual([link(2, 8)]);
    expect(runsReplaced([{ start: 2, end: 8, bold: true, link: HEAT }], 8, 8, 3)).toEqual([{ start: 2, end: 8, bold: true, link: HEAT }, bold(8, 11)]);
    expect(runsReplaced([{ start: 2, end: 8, bold: true, link: HEAT }, bold(8, 10)], 8, 8, 1)).toEqual([{ start: 2, end: 8, bold: true, link: HEAT }, bold(8, 11)]);
  });

  it('does not take in letters typed at its very start, nor at the very start of the words', () => {
    expect(runsReplaced([link(2, 8)], 2, 2, 3)).toEqual([link(5, 11)]);
    expect(runsReplaced([link(0, 4)], 0, 0, 2)).toEqual([link(2, 6)]);
    expect(runsReplaced([{ start: 0, end: 4, italic: true, link: HEAT }], 0, 0, 2)).toEqual([italic(0, 2), { start: 2, end: 6, italic: true, link: HEAT }]);
  });

  it('does not take in letters typed where it touches another link: they are in neither', () => {
    expect(runsReplaced([link(0, 4), link(4, 8, LIGHT)], 4, 4, 1)).toEqual([link(0, 4), link(5, 9, LIGHT)]);
  });

  it('takes in words put in place of letters that were all of them in it, and only then', () => {
    // Some of its letters, and all of them: a linked word typed over is still the link.
    expect(runsReplaced([link(2, 8)], 3, 6, 1)).toEqual([link(2, 6)]);
    expect(runsReplaced([link(2, 8)], 2, 8, 4)).toEqual([link(2, 6)]);
    expect(runsReplaced([link(2, 8)], 2, 5, 1)).toEqual([link(2, 6)]);
    // Reaching out of it at either end, or over two of them, or over two that open different pages.
    expect(runsReplaced([link(2, 8)], 1, 5, 2)).toEqual([link(3, 6)]);
    expect(runsReplaced([link(2, 8)], 5, 9, 2)).toEqual([link(2, 5)]);
    expect(runsReplaced([link(2, 4), link(6, 8)], 3, 7, 2)).toEqual([link(2, 3), link(5, 6)]);
    expect(runsReplaced([link(2, 4), link(4, 8, LIGHT)], 3, 6, 2)).toEqual([link(2, 3), link(5, 7, LIGHT)]);
    // The other marks are the first replaced letter's, as ever, whatever becomes of the link.
    expect(runsReplaced([{ start: 2, end: 8, bold: true, link: HEAT }], 5, 9, 2)).toEqual([{ start: 2, end: 5, bold: true, link: HEAT }, bold(5, 7)]);
  });

  it('is never given to new letters by the marks they are told to take: only by where they are put', () => {
    expect(runsReplaced([], 0, 0, 2, { link: HEAT })).toEqual([]);
    expect(runsReplaced([link(0, 4)], 4, 4, 2, { bold: true, link: HEAT })).toEqual([link(0, 4), bold(4, 6)]);
    expect(runsReplaced([link(0, 4)], 2, 2, 2, { bold: true, link: LIGHT })).toEqual([link(0, 2), { start: 2, end: 4, bold: true, link: HEAT }, link(4, 6)]);
    expect(runsReplaced([link(0, 4)], 2, 2, 2, {})).toEqual([link(0, 6)]);
    expect(marksPending({ bold: true, shift: 'sub', link: HEAT, later: 1 })).toEqual({ bold: true, shift: 'sub', later: 1 });
  });

  it('is among the marks new letters take only where they would be in it', () => {
    const runs = [{ start: 2, end: 8, bold: true, link: HEAT }];
    expect(marksTyped(runs, 5, 5)).toEqual({ bold: true, link: HEAT });
    expect(marksTyped(runs, 8, 8)).toEqual({ bold: true });
    expect(marksTyped(runs, 2, 2)).toEqual({});
    expect(marksTyped(runs, 2, 8)).toEqual({ bold: true, link: HEAT });
    expect(marksTyped(runs, 5, 9)).toEqual({ bold: true });
  });

  it('is put on every letter of a stretch, over whatever link each had, and leaves their other marks', () => {
    expect(runsLinked([], 2, 6, HEAT)).toEqual([link(2, 6)]);
    expect(runsLinked([bold(0, 4)], 2, 6, HEAT)).toEqual([bold(0, 2), { start: 2, end: 4, bold: true, link: HEAT }, link(4, 6)]);
    expect(runsLinked([link(0, 8)], 2, 6, LIGHT)).toEqual([link(0, 2), link(2, 6, LIGHT), link(6, 8)]);
    expect(runsLinked([link(0, 3), link(3, 8, LIGHT)], 0, 8, SOUND)).toEqual([link(0, 8, SOUND)]);
  });

  it('is taken off every letter of a stretch, and only those', () => {
    expect(runsLinked([link(0, 8)], 2, 6, null)).toEqual([link(0, 2), link(6, 8)]);
    expect(runsLinked([{ start: 0, end: 8, underline: true, link: HEAT }], 0, 8, null)).toEqual([{ start: 0, end: 8, underline: true }]);
    expect(runsLinked([bold(0, 4)], 0, 4, null)).toEqual([bold(0, 4)]);
  });

  it('is not put on or taken off over no letters, and what is no web address is put on nothing', () => {
    const runs = [link(0, 4)];
    expect(runsLinked(runs, 2, 2, LIGHT)).toBe(runs);
    expect(runsLinked(runs, 2, 2, null)).toBe(runs);
    expect(runsLinked([], 0, 4, 'javascript:alert(1)')).toEqual([]);
  });

  describe('at a place in the words, which the control for it shows', () => {
    const runs: TextRun[] = [link(2, 5), { start: 5, end: 8, bold: true, link: HEAT }, link(8, 10, LIGHT), bold(12, 14)];

    it('is, at a caret, the link a letter typed there would be in, with the whole of where it is', () => {
      expect(linkAt(runs, 3, 3)).toEqual({ address: HEAT, start: 2, end: 8 });
      // Through a change of its other marks it is still the one link.
      expect(linkAt(runs, 5, 5)).toEqual({ address: HEAT, start: 2, end: 8 });
      expect(linkAt(runs, 9, 9)).toEqual({ address: LIGHT, start: 8, end: 10 });
    });

    it('is none at a caret at either end of one, or between two, or in words with none', () => {
      expect(linkAt(runs, 2, 2)).toBeNull();
      expect(linkAt(runs, 8, 8)).toBeNull();
      expect(linkAt(runs, 10, 10)).toBeNull();
      expect(linkAt(runs, 0, 0)).toBeNull();
      expect(linkAt(runs, 13, 13)).toBeNull();
      expect(linkAt([link(0, 4)], 0, 0)).toBeNull();
      expect(linkAt([link(0, 4)], 4, 4)).toBeNull();
    });

    it('is, over some letters, the link every one of them is in', () => {
      expect(linkAt(runs, 3, 4)).toEqual({ address: HEAT, start: 2, end: 8 });
      expect(linkAt(runs, 2, 8)).toEqual({ address: HEAT, start: 2, end: 8 });
      expect(linkAt(runs, 4, 7)).toEqual({ address: HEAT, start: 2, end: 8 });
      expect(linkAt(runs, 9, 10)).toEqual({ address: LIGHT, start: 8, end: 10 });
    });

    it('is none over letters that are not all in one: some in none, or in two that open different pages', () => {
      expect(linkAt(runs, 1, 4)).toBeNull();
      expect(linkAt(runs, 7, 9)).toBeNull();
      expect(linkAt(runs, 9, 11)).toBeNull();
      expect(linkAt(runs, 12, 14)).toBeNull();
      expect(linkAt([link(0, 2), link(4, 6)], 0, 6)).toBeNull();
    });

    it('agrees with the marks the buttons show there', () => {
      expect(marksAt(runs, 3, 3)).toEqual({ link: HEAT });
      expect(marksAt(runs, 6, 6)).toEqual({ bold: true, link: HEAT });
      expect(marksAt(runs, 8, 8)).toEqual({ bold: true });
      expect(marksAt(runs, 4, 7)).toEqual({ link: HEAT });
      expect(marksAt(runs, 7, 9)).toEqual({});
    });
  });

  it('is part of the piece it is drawn in', () => {
    expect(piecesOf('Heat rises', [link(0, 4), { start: 5, end: 10, underline: true, link: LIGHT }])).toEqual([
      { text: 'Heat', marks: { link: HEAT } },
      { text: ' ', marks: {} },
      { text: 'rises', marks: { underline: true, link: LIGHT } },
    ]);
  });
});

describe('a color on some of the words', () => {
  it('is a mark of its stretch, written after its link and before any mark this version does not know', () => {
    const given = [{ start: 0, end: 4, later: 1, color: RED, link: HEAT, shift: 'sub', underline: true, italic: true, bold: true }];
    expect(JSON.stringify(runsIn('Heat rises', given))).toBe(`[{"start":0,"end":4,"bold":true,"italic":true,"underline":true,"shift":"sub","link":"${HEAT}","color":"${RED}","later":1}]`);
  });

  it('is kept as it is written, capitals and a see-through part with it, as the color of a box is', () => {
    expect(runsIn('Heat rises', [color(0, 4, '#C0392B'), color(5, 10, '#ffe60080')])).toEqual([color(0, 4, '#C0392B'), color(5, 10, '#ffe60080')]);
  });

  it('is read as not given when it is no color a box could have: a lesson with one is refused before it is read, and nothing else draws one', () => {
    for (const bad of ['red', '#fff', 'c0392b', '', 7, false, null, { is: RED }]) {
      expect(runsIn('Heat rises', [{ start: 0, end: 4, color: bad }]), String(bad)).toEqual([]);
      expect(runsIn('Heat rises', [{ start: 0, end: 4, bold: true, color: bad }]), String(bad)).toEqual([bold(0, 4)]);
    }
  });

  it('is one stretch with a neighbour only when the color is written the very same, and every other mark with it', () => {
    expect(runsIn('Heat rises', [color(0, 2), color(2, 4)])).toEqual([color(0, 4)]);
    expect(runsIn('Heat rises', [color(0, 2), color(2, 4, GREEN)])).toEqual([color(0, 2), color(2, 4, GREEN)]);
    expect(runsIn('Heat rises', [color(0, 2), { start: 2, end: 4, bold: true, color: RED }])).toEqual([color(0, 2), { start: 2, end: 4, bold: true, color: RED }]);
    expect(runsIn('Heat rises', [color(0, 2), bold(2, 4)])).toEqual([color(0, 2), bold(2, 4)]);
  });

  it('is laid over the color before it where two stretches lie over one another, as any mark is', () => {
    expect(runsIn('Heat rises', [color(0, 6), color(4, 10, GREEN)])).toEqual([color(0, 4), color(4, 10, GREEN)]);
  });

  it('moves with its words, and goes on in what is typed after its last letter or put in place of its letters: the rule of every mark but a link', () => {
    const runs = [color(5, 10)];
    expect(runsReplaced(runs, 0, 0, 2)).toEqual([color(7, 12)]);
    expect(runsReplaced(runs, 10, 10, 3)).toEqual([color(5, 13)]);
    expect(runsReplaced(runs, 7, 7, 3)).toEqual([color(5, 13)]);
    // At its very start the letter before is what a new letter goes by, and that one has no color.
    expect(runsReplaced(runs, 5, 5, 3)).toEqual([color(8, 13)]);
    expect(runsReplaced(runs, 5, 8, 1)).toEqual([color(5, 8)]);
    expect(runsReplaced(runs, 4, 10, 0)).toEqual([]);
    expect(marksTyped(runs, 10, 10)).toEqual({ color: RED });
    expect(marksPending({ bold: true, link: HEAT, color: RED })).toEqual({ bold: true, color: RED });
  });
});

describe('a color put on some of the words, or taken off them', () => {
  it('is put on every letter of a stretch, over whatever color each had, and leaves their other marks', () => {
    expect(runsColored([], 2, 6, RED)).toEqual([color(2, 6)]);
    expect(runsColored([color(0, 4, GREEN), bold(4, 8)], 2, 6, RED)).toEqual([color(0, 2, GREEN), color(2, 4), { start: 4, end: 6, bold: true, color: RED }, bold(6, 8)]);
    expect(runsColored([link(0, 4)], 0, 4, RED)).toEqual([{ start: 0, end: 4, link: HEAT, color: RED }]);
  });

  it('is taken off every letter of a stretch, and only those, which are then the color of their box', () => {
    expect(runsColored([color(0, 8)], 2, 6, null)).toEqual([color(0, 2), color(6, 8)]);
    expect(runsColored([{ start: 0, end: 4, bold: true, color: RED }], 0, 4, null)).toEqual([bold(0, 4)]);
    expect(runsColored([bold(0, 4)], 0, 4, null)).toEqual([bold(0, 4)]);
  });

  it('is not put on or taken off over no letters, and what is no color is put on nothing', () => {
    const runs = [color(0, 4)];
    expect(runsColored(runs, 2, 2, GREEN)).toBe(runs);
    expect(runsColored(runs, 2, 2, null)).toBe(runs);
    expect(runsColored([], 0, 4, 'red')).toEqual([]);
  });
});

describe('the color that the control for it shows', () => {
  const runs = runsIn('Read this page now', [color(0, 4), { start: 5, end: 9, link: HEAT }, { start: 10, end: 14, link: HEAT, color: GREEN }]);

  it('is, of some marks, the color they give, and else the color of the box: but none for a link with no color of its own, which is drawn as a link is', () => {
    expect(colorDrawn({ color: RED, bold: true }, INK)).toBe(RED);
    expect(colorDrawn({ bold: true }, INK)).toBe(INK);
    expect(colorDrawn({ link: HEAT }, INK)).toBeNull();
    expect(colorDrawn({ link: HEAT, color: RED }, INK)).toBe(RED);
  });

  it('is, at a caret, the color a letter typed there would be', () => {
    expect(colorAt(runs, 2, 2, INK)).toBe(RED);
    expect(colorAt(runs, 4, 4, INK)).toBe(RED);
    expect(colorAt(runs, 5, 5, INK)).toBe(INK);
    expect(colorAt(runs, 16, 16, INK)).toBe(INK);
    // Inside a link, what is typed is in the link.
    expect(colorAt(runs, 7, 7, INK)).toBeNull();
    expect(colorAt(runs, 12, 12, INK)).toBe(GREEN);
  });

  it('is, over some letters, the one color every one of them is drawn in, and none where they are not all one', () => {
    expect(colorAt(runs, 0, 4, INK)).toBe(RED);
    expect(colorAt(runs, 14, 18, INK)).toBe(INK);
    expect(colorAt(runs, 2, 5, INK)).toBeNull();
    expect(colorAt(runs, 5, 9, INK)).toBeNull();
    expect(colorAt(runs, 10, 14, INK)).toBe(GREEN);
    // Letters with the color of the box as their own are the color of those with none.
    expect(colorAt([color(0, 2, '#1C2530')], 0, 4, INK)).toBe('#1C2530');
    expect(colorAt([color(2, 4, '#1C2530')], 0, 4, INK)).toBe(INK);
    expect(colorAt(runs, 0, 4, RED)).toBe(RED);
  });

  it('is said to be mixed over letters drawn in more than one color, where words drawn as a link is are one color and not the color of any other', () => {
    const mixed = (start: number, end: number): boolean => colorsMixed(runs, start, end, INK);
    expect([mixed(0, 4), mixed(14, 18), mixed(5, 9), mixed(10, 14), mixed(7, 7), mixed(3, 3)]).toEqual([false, false, false, false, false, false]);
    expect([mixed(2, 5), mixed(4, 6), mixed(8, 11), mixed(0, 18)]).toEqual([true, true, true, true]);
    // The color of the box written on a letter is the color of a letter with none, whatever its capitals.
    expect(colorsMixed([color(0, 2, '#1C2530')], 0, 4, INK)).toBe(false);
    expect(colorsMixed([color(0, 2, INK)], 0, 4, RED)).toBe(true);
  });

  it('are listed in order, each stretch of one color once with how far it reaches, whatever other marks part its words', () => {
    const several = runsIn('Read this page now', [color(0, 2), { start: 2, end: 4, bold: true, color: RED }, color(4, 9, GREEN), bold(9, 12), color(15, 18)]);
    expect(colorsIn(several)).toEqual([
      { color: RED, start: 0, end: 4 },
      { color: GREEN, start: 4, end: 9 },
      { color: RED, start: 15, end: 18 },
    ]);
    // Two stretches of the one color with letters of no color between them are two, though those letters are marked or not.
    expect(colorsIn([color(0, 2), color(4, 6)])).toEqual([{ color: RED, start: 0, end: 2 }, { color: RED, start: 4, end: 6 }]);
    expect(colorsIn([color(0, 2), bold(2, 4), color(4, 6)])).toEqual([{ color: RED, start: 0, end: 2 }, { color: RED, start: 4, end: 6 }]);
    expect(colorsIn([])).toEqual([]);
    expect(colorsIn([bold(0, 4)])).toEqual([]);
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

const ADDRESSES = [HEAT, LIGHT, SOUND];
/** The colors words are given here: the box's own among them, and one color written two ways. */
const COLORS = [RED, GREEN, INK, '#C0392B'];

/** The color a letter is drawn in, of a list kept letter by letter, in a box of a color: its own, else the box's, and for a link with none, that of a link. */
const plainColor = (marks: TextMarks, boxColor: string): string => (marks.color ?? (marks.link === undefined ? boxColor : 'the color of a link')).toLowerCase();

/** The link of each letter from `start` to `end` of a list kept letter by letter, if every one of them is in the same one. */
function plainLinkOver(letters: Letters, start: number, end: number): string | undefined {
  const first = letters[start]?.link;
  return end > start && letters.slice(start, end).every((marks) => marks.link === first) ? first : undefined;
}

/**
 * The link that words put in place of those from `start` to `end` are in, of a list kept letter by letter: the
 * one every replaced letter was in, or with none replaced, the one the letters on both sides are in.
 */
function plainLinkTyped(letters: Letters, start: number, end: number): string | undefined {
  if (end > start) return plainLinkOver(letters, start, end);
  return start > 0 && start < letters.length ? plainLinkOver(letters, start - 1, start + 1) : undefined;
}

/** Marks with a link put in them or left out of them. */
function plainLinked(marks: TextMarks, address: string | undefined): TextMarks {
  const { link: _was, ...rest } = marks;
  return address === undefined ? rest : { ...rest, link: address };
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
    for (const [key, value] of Object.entries(marks)) expect(key === 'shift' ? ['sub', 'super'] : key === 'link' ? ADDRESSES : key === 'color' ? COLORS : [true], note).toContain(value);
    // The keys in the one order they are written in.
    expect(Object.keys(marks), note).toEqual(['bold', 'italic', 'underline', 'shift', 'link', 'color'].filter((key) => key in marks));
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
        const kind = upTo(9);
        if (kind >= 7) {
          // A color put on some letters, one of several, or taken off them.
          const given = upTo(4) === 0 ? null : COLORS[upTo(COLORS.length)]!;
          letters = letters.map((marks, at) => {
            if (at < start || at >= end) return marks;
            const { color: _was, ...rest } = marks;
            return given === null ? rest : { ...rest, color: given };
          });
          runs = [...runsColored(runs, start, end, given)];
        } else if (kind < 3) {
          const put = upTo(4) === 0 ? '' : PIECES[upTo(PIECES.length)]!;
          const told = upTo(4) === 0 ? ([{}, { bold: true }, { shift: 'sub' }, { italic: true, underline: true }, { bold: true, link: LIGHT }, { color: GREEN }] satisfies TextMarks[])[upTo(6)]! : undefined;
          // A link is never among the marks new letters are told to take: it is theirs by where they are put, whatever they are told.
          const taken = plainLinked(told ?? (end > start ? letters[start]! : start > 0 ? letters[start - 1]! : (letters[0] ?? {})), plainLinkTyped(letters, start, end));
          letters = [...letters.slice(0, start), ...Array.from({ length: put.length }, () => taken), ...letters.slice(end)];
          plain = [...plain.slice(0, from), ...Array.from(put), ...plain.slice(to)];
          runs = runsReplaced(runs, start, end, put.length, told);
        } else if (kind < 5) {
          // A link put on some letters, one of several addresses, or taken off them.
          const address = upTo(4) === 0 ? null : ADDRESSES[upTo(ADDRESSES.length)]!;
          letters = letters.map((marks, at) => (at >= start && at < end ? plainLinked(marks, address ?? undefined) : marks));
          runs = [...runsLinked(runs, start, end, address)];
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
        // The link at a place is the one a letter typed there would be in, and all of it: as far each way as letters are in it.
        // Asked of places in the words as they now are, none of them inside a character.
        const places = [upTo(plain.length + 1), upTo(plain.length + 1)].map((count) => plain.slice(0, count).join('').length).sort((one, other) => one - other) as [number, number];
        for (const [a, b] of [[places[0], places[0]], [places[1], places[1]], places] as const) {
          const address = plainLinkTyped(letters, a, b);
          let [first, last] = [a, b];
          while (address !== undefined && first > 0 && letters[first - 1]!.link === address) first--;
          while (address !== undefined && last < letters.length && letters[last]!.link === address) last++;
          expect(linkAt(runs, a, b), `${note}, the link from ${a} to ${b}`).toEqual(address === undefined ? null : { address, start: first, end: last });
        }
        // The color the control shows for a place is the one color every letter there is drawn in, and none where they are not all one
        // or one is drawn as a link is. At a caret it is that of a letter typed there.
        const box = COLORS[upTo(COLORS.length)]!;
        for (const [a, b] of [[places[0], places[0]], places] as const) {
          const there = b > a ? letters.slice(a, b) : [plainLinked(a > 0 ? letters[a - 1]! : (letters[0] ?? {}), plainLinkTyped(letters, a, a))];
          const drawn = new Set(there.map((marks) => plainColor(marks, box)));
          const shown = colorAt(runs, a, b, box);
          expect(shown?.toLowerCase() ?? null, `${note}, the color from ${a} to ${b}`).toBe(drawn.size === 1 && !drawn.has('the color of a link') ? [...drawn][0] : null);
        }
        // Sorted into what is the box's and what is its words', as a box is saved, every letter is drawn as it was: as bold, as
        // italic and in the color. And it is sorted one way only: sorting what was sorted changes nothing.
        const settled = runsSettled(runs, words.length, box);
        const after = lettersOf(settled.runs, words.length);
        expectNormal(settled.runs, words, note);
        expect(after.map((marks) => [marks.bold === true || settled.bold, marks.italic === true || settled.italic, plainColor(marks, settled.color)]), note).toEqual(letters.map((marks) => [marks.bold === true, marks.italic === true, plainColor(marks, box)]));
        expect(after.map(({ bold: _bold, italic: _italic, color: _color, ...rest }) => rest), note).toEqual(letters.map(({ bold: _bold, italic: _italic, color: _color, ...rest }) => rest));
        if (words.length > 0) {
          expect(settled.bold, note).toBe(letters.every((marks) => marks.bold === true));
          expect(settled.italic, note).toBe(letters.every((marks) => marks.italic === true));
          // No letter but one in a link says the color its box has, and a box is the color every letter has of its own.
          expect(after.filter((marks) => marks.link === undefined && marks.color?.toLowerCase() === settled.color.toLowerCase()), note).toEqual([]);
          const own = new Set(letters.map((marks) => marks.color?.toLowerCase()));
          expect(settled.color.toLowerCase(), note).toBe(own.size === 1 && !own.has(undefined) ? [...own][0] : box.toLowerCase());
        }
        expect(runsSettled(runsWith(settled.runs, words.length, { bold: settled.bold, italic: settled.italic }), words.length, settled.color), note).toEqual(settled);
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
