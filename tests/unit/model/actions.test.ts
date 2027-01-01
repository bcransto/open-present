import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { Lesson, LessonObject, TextObject } from '../../../src/format';
import { hasAction, isShown, tapActionOf, tapOn, tapTargets, whyNoTap as whyNoTapInClass, withTapTarget } from '../../../src/model';
import type { NoTap, Shown } from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

/** The sample lesson: o1 is a text box that starts hidden, o2 a button that toggles o1, o3 a stroke of ink. */
function parts(lesson: Lesson = sampleLesson()) {
  const [text, button, ink] = lesson.pages[0]!.objects as [LessonObject, LessonObject, LessonObject];
  return { lesson, text, button, ink };
}

const nothingTapped: Shown = new Map();

/** What is showing after a tap, with no jump made before it: what these tests of showing and hiding ask. */
function afterTap(shown: Shown, lesson: Lesson, tapped: LessonObject): Shown {
  return tapOn({ shown, trail: [] }, lesson, tapped).then.shown;
}

/** Why a tap does nothing, asked of an object of the sample lesson. */
function whyNoTap(shown: Shown, object: LessonObject): NoTap | null {
  return whyNoTapInClass({ shown, trail: [] }, sampleLesson(), object);
}

describe('an object’s tap action', () => {
  it('lists the objects it shows or hides', () => {
    const { text, button } = parts();
    expect(tapTargets(button)).toEqual(['o1']);
    expect(tapTargets(text)).toEqual([]);
  });

  it('makes it a button only if it has something to show or hide', () => {
    const { text, button } = parts();
    expect(hasAction(button)).toBe(true);
    expect(hasAction(text)).toBe(false);
    expect(hasAction({ ...button, onTap: { toggle: [] } })).toBe(false);
  });
});

describe('the one thing an object does when it is tapped', () => {
  it('is nothing for an object with no action', () => {
    expect(tapActionOf(parts().text)).toBeNull();
  });

  it('is to show and hide, to go to a page, or to open a web link', () => {
    const { text, button } = parts();
    expect(tapActionOf(button)).toEqual({ kind: 'toggle', targets: ['o1'] });
    expect(tapActionOf({ ...text, jump: { to: 'next' } })).toEqual({ kind: 'jump', jump: { to: 'next' } });
    expect(tapActionOf({ ...text, jump: { to: 'page', page: 'p3' } })).toEqual({ kind: 'jump', jump: { to: 'page', page: 'p3' } });
    expect(tapActionOf({ ...text, link: 'https://example.com/' })).toEqual({ kind: 'link', address: 'https://example.com/' });
  });

  it('is, for a tap on a letter of a text box that is in a web link, to open that link, whatever the box itself does', () => {
    const { text } = parts();
    // "Kinetic energy", with "Kinetic" a link and the "e" after the space another.
    const words = { ...text, runs: [{ start: 0, end: 7, link: 'https://example.com/kinetic' }, { start: 8, end: 9, bold: true, link: 'https://example.org/e' }] } as TextObject;
    expect(tapActionOf(words, 0)).toEqual({ kind: 'link', address: 'https://example.com/kinetic' });
    expect(tapActionOf(words, 6)).toEqual({ kind: 'link', address: 'https://example.com/kinetic' });
    expect(tapActionOf(words, 8)).toEqual({ kind: 'link', address: 'https://example.org/e' });
    // Over the box's own link, its jump, and what it shows and hides.
    for (const own of [{ link: 'https://example.com/box' }, { jump: { to: 'next' } as const }, { onTap: { toggle: ['o2'] } }]) {
      expect(tapActionOf({ ...words, ...own }, 3)).toEqual({ kind: 'link', address: 'https://example.com/kinetic' });
    }
  });

  it('is the box’s own for a tap on a letter in no link, and for a tap that is on no letter', () => {
    const { text } = parts();
    const words = { ...text, runs: [{ start: 0, end: 7, link: 'https://example.com/kinetic' }] } as TextObject;
    expect(tapActionOf(words, 7)).toBeNull();
    expect(tapActionOf(words, 10)).toBeNull();
    expect(tapActionOf(words)).toBeNull();
    expect(tapActionOf(words, 400)).toBeNull();
    const linked = { ...words, link: 'https://example.com/box' };
    expect(tapActionOf(linked, 10)).toEqual({ kind: 'link', address: 'https://example.com/box' });
    expect(tapActionOf(linked)).toEqual({ kind: 'link', address: 'https://example.com/box' });
    expect(tapActionOf({ ...words, jump: { to: 'next' } }, 9)).toEqual({ kind: 'jump', jump: { to: 'next' } });
  });

  it('is not changed by a letter for an object that has no words to link', () => {
    const { button } = parts();
    expect(tapActionOf(button, 0)).toEqual({ kind: 'toggle', targets: ['o1'] });
  });

  it('does not make a box a button that its linked words are all there is to tap in', () => {
    const { text } = parts();
    expect(hasAction({ ...text, runs: [{ start: 0, end: 7, link: 'https://example.com/kinetic' }] } as TextObject)).toBe(false);
  });

  it('makes an object with a jump or a link one that does something', () => {
    const { text } = parts();
    expect(hasAction({ ...text, jump: { to: 'next' } })).toBe(true);
    expect(hasAction({ ...text, link: 'https://example.com/' })).toBe(true);
  });

  it('is the first of the three that does anything, for an object from elsewhere that holds more than one', () => {
    const { button } = parts();
    const all: LessonObject = { ...button, jump: { to: 'next' }, link: 'https://example.com/' };
    // What a copy of the app from before jumps does with it: it shows and hides.
    expect(tapActionOf(all)).toEqual({ kind: 'toggle', targets: ['o1'] });
    // A list with nothing in it does nothing, so the jump is what it does.
    expect(tapActionOf({ ...all, onTap: { toggle: [] } })).toEqual({ kind: 'jump', jump: { to: 'next' } });
    const { jump: _jump, onTap: _onTap, ...linked } = all;
    expect(tapActionOf({ ...linked, onTap: { toggle: [] } })).toEqual({ kind: 'link', address: 'https://example.com/' });
  });
});

describe('isShown', () => {
  it('goes by how the object starts, until a tap says otherwise', () => {
    const { text, button } = parts();
    expect(isShown(nothingTapped, text)).toBe(false);
    expect(isShown(nothingTapped, button)).toBe(true);
    expect(isShown(new Map([['o1', true]]), text)).toBe(true);
    expect(isShown(new Map([['o2', false]]), button)).toBe(false);
  });
});

describe('a tap while teaching', () => {
  // The one rule, which the app's tap and the command line's `--tap` both go by.
  it('does something only on an object that has something to show or hide, and is itself showing', () => {
    const { text, button } = parts();
    expect(whyNoTap(nothingTapped, button)).toBeNull();
    expect(whyNoTap(nothingTapped, text)).toBe('no-action');
    expect(whyNoTap(new Map([['o2', false]]), button)).toBe('hidden');
    // What it lacks first is an action: a hidden object with none is not a button at all.
    expect(whyNoTap(new Map([['o1', false]]), text)).toBe('no-action');
  });

  it('on a button that is hidden changes nothing, as on an object with no action', () => {
    const { lesson, button } = parts();
    const hidden: Shown = new Map([['o2', false]]);
    expect(afterTap(hidden, lesson, button)).toBe(hidden);
  });
});

describe('afterTap', () => {
  it('shows a hidden target, and hides it again on the next tap', () => {
    const { lesson, text, button } = parts();
    const once = afterTap(nothingTapped, lesson, button);
    expect(isShown(once, text)).toBe(true);
    const twice = afterTap(once, lesson, button);
    expect(isShown(twice, text)).toBe(false);
  });

  it('hides a target that was showing', () => {
    const { lesson, button, ink } = parts();
    button.onTap = { toggle: ['o3'] };
    expect(isShown(afterTap(nothingTapped, lesson, button), ink)).toBe(false);
  });

  it('flips each target on its own: some appear as others go', () => {
    const { lesson, text, button, ink } = parts();
    button.onTap = { toggle: ['o1', 'o3'] };
    const after = afterTap(nothingTapped, lesson, button);
    expect(isShown(after, text)).toBe(true);
    expect(isShown(after, ink)).toBe(false);
  });

  it('flips a target once even if it is listed twice', () => {
    const { lesson, text, button } = parts();
    button.onTap = { toggle: ['o1', 'o1'] };
    expect(isShown(afterTap(nothingTapped, lesson, button), text)).toBe(true);
  });

  it('reaches a target on another page', () => {
    const { lesson, button } = parts();
    const elsewhere: LessonObject = { id: 'o9', type: 'note', layer: 'middle', z: 0, hidden: true };
    lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [elsewhere] });
    button.onTap = { toggle: ['o9'] };
    expect(isShown(afterTap(nothingTapped, lesson, button), elsewhere)).toBe(true);
  });

  it('passes over a target that no longer exists', () => {
    const { lesson, button } = parts();
    button.onTap = { toggle: ['gone'] };
    expect([...afterTap(nothingTapped, lesson, button)]).toEqual([]);
  });

  it('changes nothing when the object has no action', () => {
    const { lesson, text } = parts();
    expect(afterTap(nothingTapped, lesson, text)).toBe(nothingTapped);
  });

  it('never touches the lesson, which keeps how each object starts', () => {
    const { lesson, button } = parts();
    const before = structuredClone(lesson);
    afterTap(afterTap(nothingTapped, lesson, button), lesson, button);
    expect(lesson).toStrictEqual(before);
  });
});

describe('withTapTarget', () => {
  it('adds a target, keeping the ones already there', () => {
    const { button } = parts();
    expect(withTapTarget(button, 'o3', true)).toEqual({ toggle: ['o1', 'o3'] });
  });

  it('does not add a target twice', () => {
    const { button } = parts();
    expect(withTapTarget(button, 'o1', true)).toEqual({ toggle: ['o1'] });
  });

  it('gives an object with no action its first target', () => {
    const { text } = parts();
    expect(withTapTarget(text, 'o2', true)).toEqual({ toggle: ['o2'] });
  });

  it('takes a target out, and drops the action when none are left', () => {
    const { button } = parts();
    button.onTap = { toggle: ['o1', 'o3'] };
    expect(withTapTarget(button, 'o1', false)).toEqual({ toggle: ['o3'] });
    expect(withTapTarget({ ...button, onTap: { toggle: ['o1'] } }, 'o1', false)).toBeUndefined();
  });

  it('keeps anything else a newer version put in the action', () => {
    const { button } = parts();
    const newer = { ...button, onTap: { toggle: ['o1'], sound: 'ding' } } as unknown as LessonObject;
    expect(withTapTarget(newer, 'o3', true)).toEqual({ toggle: ['o1', 'o3'], sound: 'ding' });
  });

  it('makes an action the format accepts', () => {
    const { button } = parts();
    expect(validateObject({ ...button, onTap: withTapTarget(button, 'o3', true) })).toMatchObject({ ok: true });
  });
});
