import { describe, expect, it } from 'vitest';
import type { Jump, Lesson, LessonObject, Page, TextObject } from '../../../src/format';
import { AS_CLASS_STARTS, asPagesStart, asPrepared, isMadeInClass, movedInClassOn, tapOn, whyNoTap } from '../../../src/model';
import type { ClassSoFar } from '../../../src/model';
import { deepFreeze } from '../../helpers/editing';
import { sampleLesson } from '../../helpers/sample';

/** The sample page's hidden text box, `o1`, frozen so that any attempt to alter it throws. */
const text = (): LessonObject => Object.freeze(sampleLesson().pages[0]!.objects[0]!);

describe('an object as it was prepared', () => {
  it('is the object without how far it was moved in class, every other field in its place', () => {
    const moved: LessonObject = Object.freeze({ ...text(), movedInClass: [40, -12] as [number, number], locked: true });
    const prepared = asPrepared(moved);

    expect(prepared).not.toHaveProperty('movedInClass');
    expect(prepared).toEqual({ ...text(), locked: true });
    expect(Object.keys(prepared)).toEqual(Object.keys(moved).filter((key) => key !== 'movedInClass'));
    // The original is frozen: it was not altered to make the other.
    expect(moved.movedInClass).toEqual([40, -12]);
  });

  it('is the very same object when it was never moved', () => {
    const still = text();
    expect(asPrepared(still)).toBe(still);
  });
});

describe('what was made in class', () => {
  it('is whatever is on the class layer, of any kind, and nothing on a layer that is prepared', () => {
    for (const layer of ['base', 'middle', 'upper'] as const) expect(isMadeInClass({ ...text(), layer })).toBe(false);
    expect(isMadeInClass({ ...text(), layer: 'class' })).toBe(true);
    expect(isMadeInClass({ id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#000000', width: 2, points: [[0, 0, 0.5]] })).toBe(true);
  });
});

describe('what on a page has been moved in class', () => {
  const page = () => sampleLesson().pages[0]!;

  it('is nothing on a page as it was prepared', () => {
    expect(movedInClassOn(page())).toEqual([]);
  });

  it('is each object that is shown somewhere else while teaching, in the order they sit on the page', () => {
    const prepared = page();
    const [first, second, third] = prepared.objects;
    const moved = { ...prepared, objects: [{ ...first!, movedInClass: [40, -12] }, second!, { ...third!, movedInClass: [0, 3.5] }, ...prepared.objects.slice(3)] } as typeof prepared;
    expect(movedInClassOn(moved).map((object) => object.id)).toEqual([first!.id, third!.id]);
  });

  it('is not one that was dragged and ended where it began', () => {
    const prepared = page();
    const [first, ...rest] = prepared.objects;
    const back = { ...prepared, objects: [{ ...first!, movedInClass: [0, 0] }, ...rest] } as typeof prepared;
    expect(movedInClassOn(back)).toEqual([]);
  });
});

/**
 * A lesson of five pages, `p1` to `p5`, each with a box that jumps: `b1` on
 * the first page and so on. A menu and its sections, as the owner means to
 * use jumps. Frozen, so a tap that altered the lesson would throw.
 */
function fivePages(jumps: Partial<Record<string, Jump>> = {}): Lesson {
  const box = (id: string): LessonObject => ({ id, type: 'shape', layer: 'middle', z: 0, shape: 'rect', x: 10, y: 10, width: 50, height: 30, fill: null, stroke: '#000000', strokeWidth: 1, ...(jumps[id] ? { jump: jumps[id] } : {}) }) as LessonObject;
  const pages: Page[] = [1, 2, 3, 4, 5].map((number) => ({ id: `p${number}`, size: [612, 792], background: null, objects: [box(`b${number}`)] }));
  const lesson: Lesson = { format: 'openpresent', formatVersion: 2, title: 'Menu', pages };
  deepFreeze(lesson);
  return lesson;
}

const box = (lesson: Lesson, id: string): LessonObject => lesson.pages.flatMap((page) => page.objects).find((object) => object.id === id)!;

/** Taps boxes one after another, as a class goes, and says the page each tap went to, or `null` for a tap that went nowhere. */
function tapping(lesson: Lesson, ids: readonly string[], from: ClassSoFar = AS_CLASS_STARTS): { went: Array<string | null>; now: ClassSoFar } {
  let now = from;
  const went = ids.map((id) => {
    const tap = tapOn(now, lesson, box(lesson, id));
    now = tap.then;
    return tap.does === 'jump' ? tap.to.id : null;
  });
  return { went, now };
}

describe('a tap that goes to a page', () => {
  it('goes to the first page, the last, the one before the page the object is on, and the one after', () => {
    const lesson = fivePages({ b1: { to: 'last' }, b2: { to: 'next' }, b3: { to: 'first' }, b4: { to: 'previous' } });
    expect(tapping(lesson, ['b1']).went).toEqual(['p5']);
    expect(tapping(lesson, ['b2']).went).toEqual(['p3']);
    expect(tapping(lesson, ['b3']).went).toEqual(['p1']);
    expect(tapping(lesson, ['b4']).went).toEqual(['p3']);
  });

  it('goes to a chosen page by its id, wherever the page now is among the others', () => {
    const lesson = fivePages({ b1: { to: 'page', page: 'p4' } });
    expect(tapping(lesson, ['b1']).went).toEqual(['p4']);
    const [first, second, third, fourth, fifth] = lesson.pages as [Page, Page, Page, Page, Page];
    const reordered: Lesson = { ...lesson, pages: [fourth, first, fifth, second, third] };
    expect(tapping(reordered, ['b1']).went).toEqual(['p4']);
  });

  it('previous is the page before in the lesson, not the page the teacher came from', () => {
    const lesson = fivePages({ b1: { to: 'page', page: 'p4' }, b4: { to: 'previous' } });
    expect(tapping(lesson, ['b1', 'b4']).went).toEqual(['p4', 'p3']);
  });

  it.each<[string, Jump, string]>([
    ['before the first page', { to: 'previous' }, 'b1'],
    ['after the last', { to: 'next' }, 'b5'],
    ['to the first page from the first', { to: 'first' }, 'b1'],
    ['to the last from the last', { to: 'last' }, 'b5'],
    ['to the page the object is on', { to: 'page', page: 'p2' }, 'b2'],
    ['to a page that is not in the lesson', { to: 'page', page: 'gone' }, 'b3'],
    ['back, when no tap has jumped yet', { to: 'back' }, 'b3'],
  ])('goes nowhere %s, and changes nothing', (_where, jump, id) => {
    const lesson = fivePages({ [id]: jump });
    const tap = tapOn(AS_CLASS_STARTS, lesson, box(lesson, id));
    expect(tap).toEqual({ does: 'nothing', why: 'nowhere', then: AS_CLASS_STARTS });
    expect(tap.then).toBe(AS_CLASS_STARTS);
    expect(whyNoTap(AS_CLASS_STARTS, lesson, box(lesson, id))).toBe('nowhere');
  });

  it('does nothing from an object that is hidden, until something shows it', () => {
    const lesson = fivePages({ b2: { to: 'next' } });
    const hidden: ClassSoFar = { shown: new Map([['b2', false]]), trail: [] };
    expect(whyNoTap(hidden, lesson, box(lesson, 'b2'))).toBe('hidden');
    expect(tapOn(hidden, lesson, box(lesson, 'b2')).then).toBe(hidden);
  });

  it('leaves what is showing as it was', () => {
    const lesson = fivePages({ b2: { to: 'next' } });
    const now: ClassSoFar = { shown: new Map([['b4', false]]), trail: [] };
    expect(tapOn(now, lesson, box(lesson, 'b2')).then.shown).toBe(now.shown);
  });
});

describe('back to where I was', () => {
  const menu = { b1: { to: 'page', page: 'p3' }, b3: { to: 'page', page: 'p5' }, b5: { to: 'back' }, b4: { to: 'back' }, b2: { to: 'next' } } as const;

  it('returns to the page a tap jumped from', () => {
    const lesson = fivePages(menu);
    expect(tapping(lesson, ['b1', 'b3', 'b5']).went).toEqual(['p3', 'p5', 'p3']);
  });

  it('is a trail: back again goes to the page before that, and then there is nowhere left to go', () => {
    const lesson = fivePages({ ...menu, b3: { to: 'back' } });
    // Menu to a section, on to a part of it, and back twice.
    const there = tapping(lesson, ['b1']);
    const further = tapOn(there.now, lesson, { ...box(lesson, 'b3'), jump: { to: 'page', page: 'p5' } });
    expect(further.then.trail).toEqual(['p1', 'p3']);
    const back = tapping(lesson, ['b5', 'b3', 'b3'], further.then);
    expect(back.went).toEqual(['p3', 'p1', null]);
    expect(back.now.trail).toEqual([]);
  });

  it('is to the page the jump was made from, whatever pages were turned to by key or by button since', () => {
    const lesson = fivePages(menu);
    // From the menu to page 3. The teacher then turns on to page 4, which taps nothing, and taps Back there.
    expect(tapping(lesson, ['b1', 'b4']).went).toEqual(['p3', 'p1']);
  });

  it('counts every jump a tap makes, to a place as to a chosen page, and not the going back itself', () => {
    const lesson = fivePages(menu);
    const { went, now } = tapping(lesson, ['b2', 'b3', 'b5', 'b3', 'b5']);
    expect(went).toEqual(['p3', 'p5', 'p3', 'p5', 'p3']);
    expect(now.trail).toEqual(['p2']);
  });

  it('passes over a page that has been deleted since, to the one before it', () => {
    const lesson = fivePages(menu);
    const { now } = tapping(lesson, ['b1', 'b3']);
    expect(now.trail).toEqual(['p1', 'p3']);
    const without: Lesson = { ...lesson, pages: lesson.pages.filter((page) => page.id !== 'p3') };
    const tap = tapOn(now, without, box(without, 'b5'));
    expect(tap).toMatchObject({ does: 'jump', to: { id: 'p1' }, then: { trail: [] } });
    // And goes nowhere if every page on the trail is gone.
    const none: Lesson = { ...lesson, pages: lesson.pages.filter((page) => page.id !== 'p3' && page.id !== 'p1') };
    expect(tapOn(now, none, box(none, 'b5')).does).toBe('nothing');
  });

  it('goes by the page’s id, so it lands on a page that has been moved since', () => {
    const lesson = fivePages(menu);
    const { now } = tapping(lesson, ['b1']);
    const moved: Lesson = { ...lesson, pages: [...lesson.pages].reverse() };
    expect(tapping(moved, ['b4'], now).went).toEqual(['p1']);
  });

  it('passes over the page the teacher is already on', () => {
    const lesson = fivePages({ ...menu, b3: { to: 'back' } });
    // From the menu to page 3 and on to page 5, then back to page 3 by key: Back there goes to the menu.
    const { now } = tapping(lesson, ['b1']);
    const on = tapOn(now, lesson, { ...box(lesson, 'b3'), jump: { to: 'page', page: 'p5' } }).then;
    expect(on.trail).toEqual(['p1', 'p3']);
    expect(tapping(lesson, ['b3'], on)).toMatchObject({ went: ['p1'], now: { trail: [] } });
  });
});

/** A text box that shows, with the id of the box on the second of the five pages, whose words "Read this page" have "this" a web link. */
const readThisPage = (): TextObject => ({ id: 'b2', type: 'text', layer: 'middle', z: 0, x: 72, y: 140, width: 300, text: 'Read this page', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530', runs: [{ start: 5, end: 9, link: 'https://example.com/this' }] });

describe('a tap that opens a web link', () => {
  it('says the address, and changes nothing of the class', () => {
    const lesson = fivePages();
    const linked: LessonObject = { ...box(lesson, 'b2'), link: 'https://example.com/a' };
    const now: ClassSoFar = { shown: new Map([['b4', false]]), trail: ['p1'] };
    expect(tapOn(now, lesson, linked)).toEqual({ does: 'link', address: 'https://example.com/a', then: now });
    expect(tapOn(now, lesson, linked).then).toBe(now);
    expect(whyNoTap(now, lesson, linked)).toBeNull();
  });

  it('opens nothing from an object that is hidden', () => {
    const lesson = fivePages();
    const linked: LessonObject = { ...box(lesson, 'b2'), link: 'https://example.com/a' };
    expect(tapOn({ shown: new Map([['b2', false]]), trail: [] }, lesson, linked).does).toBe('nothing');
  });

  it('says the address of the linked words a tap lands on, and for the rest of the box does what the box does', () => {
    const lesson = fivePages();
    const words = readThisPage();
    const now: ClassSoFar = { shown: new Map([['b4', false]]), trail: ['p1'] };
    expect(tapOn(now, lesson, words, 6)).toEqual({ does: 'link', address: 'https://example.com/this', then: now });
    expect(whyNoTap(now, lesson, words, 6)).toBeNull();
    // A plain box does nothing where its words are not linked.
    expect(tapOn(now, lesson, words, 2)).toEqual({ does: 'nothing', why: 'no-action', then: now });
    expect(tapOn(now, lesson, words)).toEqual({ does: 'nothing', why: 'no-action', then: now });
    expect(whyNoTap(now, lesson, words, 2)).toBe('no-action');
    // A box that opens a link of its own opens that one there.
    const both: LessonObject = { ...words, link: 'https://example.com/box' };
    expect(tapOn(now, lesson, both, 2)).toEqual({ does: 'link', address: 'https://example.com/box', then: now });
    expect(tapOn(now, lesson, both, 6)).toEqual({ does: 'link', address: 'https://example.com/this', then: now });
  });

  it('leaves the trail alone for a tap on linked words in a box that jumps, and jumps for a tap on its other words', () => {
    const lesson = fivePages();
    // The page an object is on is found by its id, so this box stands where `b2` is, on the second page.
    const words: LessonObject = { ...readThisPage(), jump: { to: 'next' } };
    const now: ClassSoFar = { shown: new Map(), trail: [] };
    expect(tapOn(now, lesson, words, 6)).toEqual({ does: 'link', address: 'https://example.com/this', then: now });
    expect(tapOn(now, lesson, words, 2)).toMatchObject({ does: 'jump', to: { id: 'p3' }, then: { trail: ['p2'] } });
  });

  it('opens nothing from linked words in a box that is hidden', () => {
    const lesson = fivePages();
    const words = readThisPage();
    expect(tapOn({ shown: new Map([['b2', false]]), trail: [] }, lesson, words, 6)).toEqual({ does: 'nothing', why: 'hidden', then: { shown: new Map([['b2', false]]), trail: [] } });
  });
});

describe('pages put back as they start, for the next class', () => {
  it('undoes what taps showed and hid on those pages, and leaves the other pages and the trail', () => {
    const lesson = fivePages();
    const now: ClassSoFar = { shown: new Map([['b1', false], ['b2', false], ['b3', true]]), trail: ['p1'] };
    const after = asPagesStart(now, [lesson.pages[1]!, lesson.pages[2]!]);
    expect([...after.shown]).toEqual([['b1', false]]);
    expect(after.trail).toBe(now.trail);
    expect([...asPagesStart(now, lesson.pages).shown]).toEqual([]);
  });

  it('is the very class it was given when no tap has changed those pages, so that it can be told there is nothing to put back', () => {
    const lesson = fivePages();
    const now: ClassSoFar = { shown: new Map([['b1', false]]), trail: ['p1'] };
    expect(asPagesStart(now, [lesson.pages[3]!])).toBe(now);
    expect(asPagesStart(AS_CLASS_STARTS, lesson.pages)).toBe(AS_CLASS_STARTS);
  });
});

