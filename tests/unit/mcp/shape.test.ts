import { describe, expect, it } from 'vitest';
import { misfit, understood } from '../../../mcp/shape.ts';
import type { Shape } from '../../../mcp/shape.ts';

describe('the fields of what is sent', () => {
  // `in` finds what every object is made from, `constructor` and `toString` among it, as if each had it.
  const named: Shape = { type: 'object', properties: { toString: { type: 'string' as const } }, required: ['toString'], additionalProperties: false };

  it('are its own, and never what every object answers to', () => {
    expect(misfit(named, {}, '')).toBe('"toString" is needed.');
    expect(misfit(named, { toString: 'x' }, '')).toBeNull();
    expect(misfit(named, { toString: 'x', constructor: 1 }, '')).toBe('There is no "constructor": the fields are "toString".');
    expect(misfit(named, JSON.parse('{"toString": "x", "__proto__": {}}'), '')).toBe('There is no "__proto__": the fields are "toString".');
  });
});

/** What is wrong with a value for a shape, as `misfit` says it, or null for a value that fits. Each row: what it shows, the shape, the value, and the refusal. */
type Row = [what: string, shape: Shape, value: unknown, refusal: string | null];

const text: Shape = { type: 'string', minLength: 1, maxLength: 3 };
const count: Shape = { type: 'integer', minimum: 1, maximum: 10 };
const size: Shape = { type: 'number', minimum: 0.5, maximum: 3 };
const mode: Shape = { enum: ['prep', 'teach'] };
const point: Shape = { type: 'array', prefixItems: [{ type: 'number' }, { type: 'number' }], minItems: 2, maxItems: 2, 'x-names': ['x', 'y'] };
const corners: Shape = { type: 'array', prefixItems: [{ type: 'number' }, { type: 'number' }, { type: 'number' }], minItems: 1 };
const pages: Shape = { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 1, maxItems: 3, uniqueItems: true };
const object: Shape = { type: 'object', properties: { id: { type: 'string' }, at: point, style: { type: 'object', properties: { size: count }, additionalProperties: false } }, required: ['id'], additionalProperties: false };

const TEXT = 'string (1 to 3 letters)';
const COUNT = 'whole number (1 to 10)';
const OBJECT = '{ id: string; at?: [x: number, y: number]; style?: { size?: whole number (1 to 10) } }';

const rows: Row[] = [
  // Text, by how many letters.
  ['text that fits', text, 'abc', null],
  ['text at its fewest letters', text, 'a', null],
  ['text with too few letters', text, '', `v must be ${TEXT}, not "".`],
  ['text with too many letters', text, 'abcd', `v must be ${TEXT}, not "abcd".`],
  ['a number where text is wanted', text, 5, `v must be ${TEXT}, not 5.`],
  ['nothing where text is wanted', text, undefined, `v must be ${TEXT}, not nothing.`],
  ['text with a fewest and no most', { type: 'string', minLength: 2 }, 'a', 'v must be string (at least 2 letters), not "a".'],
  ['text with a most and no fewest', { type: 'string', maxLength: 2 }, 'abc', 'v must be string (at most 2 letters), not "abc".'],
  ['text of any length', { type: 'string' }, '', null],

  // Numbers, whole and not, at and past their ends.
  ['a whole number at its least', count, 1, null],
  ['a whole number at its most', count, 10, null],
  ['a whole number under its least', count, 0, `v must be ${COUNT}, not 0.`],
  ['a whole number over its most', count, 11, `v must be ${COUNT}, not 11.`],
  ['a number that is not whole', count, 1.5, `v must be ${COUNT}, not 1.5.`],
  ['text that reads as a number', count, '5', `v must be ${COUNT}, not "5".`],
  ['a number that is none', count, Number.NaN, `v must be ${COUNT}, not null.`],
  ['a number without end', { type: 'number' }, Number.POSITIVE_INFINITY, 'v must be number, not null.'],
  ['a number that need not be whole, at its least', size, 0.5, null],
  ['a number that need not be whole, under its least', size, 0.49, 'v must be number (0.5 to 3), not 0.49.'],
  ['a number with a least and no most', { type: 'number', minimum: 0 }, -1, 'v must be number (0 or more), not -1.'],
  ['a number with a most and no least', { type: 'integer', maximum: 5 }, 6, 'v must be whole number (5 or less), not 6.'],

  // Yes or no, nothing, one value, one of some, and one shape or another.
  ['yes or no', { type: 'boolean' }, false, null],
  ['text where yes or no is wanted', { type: 'boolean' }, 'true', 'v must be boolean, not "true".'],
  ['null where null is wanted', { type: 'null' }, null, null],
  ['nothing where null is wanted', { type: 'null' }, undefined, 'v must be null, not nothing.'],
  ['the one value wanted', { const: 'addText' }, 'addText', null],
  ['another than the one value wanted', { const: 'addText' }, 'addtext', 'v must be "addText", not "addtext".'],
  ['one of the values wanted', mode, 'teach', null],
  ['none of the values wanted', mode, 'Teach', 'v must be "prep" | "teach", not "Teach".'],
  ['the first of two shapes', { anyOf: [text, { type: 'null' }] }, 'ab', null],
  ['the second of two shapes', { anyOf: [text, { type: 'null' }] }, null, null],
  ['neither of two shapes', { anyOf: [text, { type: 'null' }] }, 7, `v must be ${TEXT} | null, not 7.`],

  // A list of a set length: each place its own shape, named in the refusal, and the whole list refused for any place.
  ['a list of a set length', point, [1, 2], null],
  ['a list of a set length, one short', point, [1], 'v must be [x: number, y: number], not [1].'],
  ['a list of a set length, one over', point, [1, 2, 3], 'v must be [x: number, y: number], not [1,2,3].'],
  ['a list of a set length with a wrong place', point, [1, 'two'], 'v must be [x: number, y: number], not [1,"two"].'],
  ['what is no list', point, { x: 1, y: 2 }, 'v must be [x: number, y: number], not {"x":1,"y":2}.'],
  ['a list whose last places may be left out, with them left out', corners, [1], null],
  ['a list whose last places may be left out, with none given', corners, [], 'v must be [1: number, 2?: number, 3?: number], not [].'],

  // A list of any length: how many, each one once, and each by its place.
  ['a list within its fewest and most', pages, [3, 1, 2], null],
  ['a list at its fewest', pages, [2], null],
  ['a list with too few', pages, [], 'v must have at least 1 in it.'],
  ['a list with too many', pages, [1, 2, 3, 4], 'v can have at most 3 in it, not 4.'],
  ['a list that names one twice', pages, [1, 2, 1], 'v names one more than once.'],
  ['a list with one that does not fit, said by its place', pages, [1, 0], 'v[1] must be whole number (1 or more), not 0.'],
  ['a list of anything', { type: 'array', items: { description: 'Checked elsewhere.' } }, [1, 'two', null, {}], null],
  ['a list that says nothing of what is in it', { type: 'array' }, [1, 'two'], null],
  ['what is no list, with how many it may have', { type: 'array', items: mode, maxItems: 2 }, 'prep', 'v must be ("prep" | "teach")[] (at most 2), not "prep".'],

  // Fields: none but those named, those needed, and each said by where it is.
  ['fields that fit', object, { id: 'a', at: [0, 0], style: { size: 4 } }, null],
  ['the needed field alone', object, { id: 'a' }, null],
  ['a list where fields are wanted', object, ['a'], `v must be ${OBJECT}, not ["a"].`],
  ['null where fields are wanted', object, null, `v must be ${OBJECT}, not null.`],
  ['a field that is not one of them', object, { id: 'a', color: 'red' }, 'There is no "v.color": v takes "id", "at", "style".'],
  ['a needed field left out', object, { at: [0, 0] }, '"v.id" is needed.'],
  ['a field that does not fit', object, { id: 7 }, 'v.id must be string, not 7.'],
  ['a field within a field that does not fit', object, { id: 'a', style: { size: 0 } }, `v.style.size must be ${COUNT}, not 0.`],
  ['a field within a field that is not one of them', object, { id: 'a', style: { bold: true } }, 'There is no "v.style.bold": v.style takes "size".'],
  ['a field given as nothing, which is given', object, { id: undefined }, 'v.id must be string, not nothing.'],
  ['fields where none are taken', { type: 'object', properties: {}, additionalProperties: false }, { any: 1 }, 'There is no "v.any": v takes none.'],
  ['other fields, where the shape does not say there are none', { type: 'object', properties: { id: { type: 'string' } } }, { id: 'a', other: 1 }, null],

  // What says nothing of its kind takes anything.
  ['anything, for a shape that says no kind', { description: 'A step.' }, { do: 'anything' }, null],
];

describe('what does not fit a shape', () => {
  it.each(rows)('%s', (_what, shape, value, refusal) => {
    // Each shape here is one the server could be given: none says a word that is not checked.
    expect(misfit(understood(shape), value, 'v')).toBe(refusal);
  });

  it('is called "It" when it is the whole of what was sent, and its fields by their names alone', () => {
    expect(misfit(object, 'a', '')).toBe(`It must be ${OBJECT}, not "a".`);
    expect(misfit(object, { id: 'a', color: 'red' }, '')).toBe('There is no "color": the fields are "id", "at", "style".');
    expect(misfit(object, { id: 'a', style: { size: 0 } }, '')).toBe(`style.size must be ${COUNT}, not 0.`);
  });

  it('quotes what was given as far as sixty letters, and no further', () => {
    const fits = 'x'.repeat(58);
    expect(misfit(count, fits, 'v')).toBe(`v must be ${COUNT}, not "${fits}".`);
    expect(misfit(count, `${fits}y`, 'v')).toBe(`v must be ${COUNT}, not "${'x'.repeat(56)}....`);
  });

  it('refuses a shape that says a word it would not check, at any depth', () => {
    expect(() => understood({ type: 'string', pattern: '^a' } as Shape)).toThrow('A shape says "pattern", which is not checked.');
    expect(() => understood({ type: 'object', properties: { list: { type: 'array', items: { type: 'number', multipleOf: 2 } as Shape } } })).toThrow('A shape says "multipleOf", which is not checked.');
    expect(() => understood({ anyOf: [{ type: 'array', prefixItems: [{ format: 'date' } as Shape] }] })).toThrow('A shape says "format", which is not checked.');
    expect(() => understood({ type: 'object', additionalProperties: true as unknown as false })).toThrow('A shape allows other fields: it must say false or nothing.');
  });
});
