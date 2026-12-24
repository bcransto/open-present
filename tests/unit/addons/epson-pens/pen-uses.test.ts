import { describe, expect, it } from 'vitest';
import { PEN_SETTINGS, PEN_SETTINGS_LISTED, actsAtOnce, penAction } from '../../../../src/addons/epson-pens/pen-uses';
import type { ButtonUse, PenAction, Used } from '../../../../src/addons/epson-pens/pen-uses';
import { settingValue, settingsRefused } from '../../../../src/settings';
import type { KeptSettings, Setting } from '../../../../src/settings';
import { CORE_SETTINGS } from '../../../../src/settings/core';

/** Reads each setting from what is kept, by the rule every setting is read by. */
const reading =
  (kept: KeptSettings) =>
  <V extends string | number>(setting: Setting<V>): V =>
    settingValue(setting, kept);
const USES: ButtonUse[] = ['click', 'twoClicks', 'longPress'];
/** The same three, as the files that tell them apart say them: one click, two, and a long press. */
const USED: Used[] = [1, 2, 'long'];

describe('what the button on a pen’s side does', () => {
  it('is, with nothing chosen, what it did before it could be chosen', () => {
    const untouched = reading({});
    expect(USED.map((used) => penAction(used, 'prep', untouched))).toEqual<PenAction[]>(['undo', 'nothing', 'swapPenAndSelect']);
    expect(USED.map((used) => penAction(used, 'teach', untouched))).toEqual<PenAction[]>(['nextColour', 'swapPenAndSelect', 'undo']);
  });

  it('is what is chosen for that use, in that mode, and for no other', () => {
    const chosen = reading({ 'epson-pens.teach.click': 'nextPage', 'epson-pens.prep.longPress': 'redo' });
    expect(penAction(1, 'teach', chosen)).toBe('nextPage');
    expect(penAction(1, 'prep', chosen)).toBe('undo');
    expect(penAction('long', 'prep', chosen)).toBe('redo');
    expect(penAction('long', 'teach', chosen)).toBe('undo');
    expect(penAction(2, 'teach', chosen)).toBe('swapPenAndSelect');
  });

  it('can be any of the same eight things while teaching, and all but the revealer while preparing, where there is none', () => {
    const all: PenAction[] = ['nothing', 'undo', 'redo', 'nextColour', 'swapPenAndSelect', 'nextPage', 'previousPage', 'revealer'];
    for (const use of USES) {
      expect(PEN_SETTINGS.teach[use].choices.map((choice) => choice.value)).toEqual(all);
      expect(PEN_SETTINGS.prep[use].choices.map((choice) => choice.value)).toEqual(all.filter((action) => action !== 'revealer'));
    }
  });

  it('is its default where what is kept is the revealer for preparing, as a file written by hand might say', () => {
    expect(penAction(1, 'prep', reading({ 'epson-pens.prep.click': 'revealer' }))).toBe('undo');
    expect(penAction(1, 'teach', reading({ 'epson-pens.teach.click': 'revealer' }))).toBe('revealer');
  });

  it('never clears or resets anything: neither is there to choose', () => {
    const labels = Object.values(PEN_SETTINGS).flatMap((uses) => Object.values(uses).flatMap((setting) => setting.choices.map((choice) => choice.label)));
    expect(labels.filter((label) => /clear|reset/i.test(label))).toEqual([]);
  });
});

describe('a click of the button', () => {
  it('acts at once where two clicks do nothing, and waits to see whether a second follows where they do something', () => {
    expect(actsAtOnce('prep', reading({}))).toBe(true);
    expect(actsAtOnce('teach', reading({}))).toBe(false);
    expect(actsAtOnce('teach', reading({ 'epson-pens.teach.twoClicks': 'nothing' }))).toBe(true);
    expect(actsAtOnce('prep', reading({ 'epson-pens.prep.twoClicks': 'redo' }))).toBe(false);
  });
});

describe('the settings for the button', () => {
  const list = (): readonly Setting[] => PEN_SETTINGS_LISTED;

  it('are six, teaching’s first, each the add-on’s own by its name, and fit to be listed with the app’s own', () => {
    expect(list().map((setting) => setting.name)).toEqual([
      'epson-pens.teach.click',
      'epson-pens.teach.twoClicks',
      'epson-pens.teach.longPress',
      'epson-pens.prep.click',
      'epson-pens.prep.twoClicks',
      'epson-pens.prep.longPress',
    ]);
    expect(settingsRefused([...CORE_SETTINGS, ...list()])).toBeNull();
  });

  it('each say on the Settings screen which mode and which use they are for, no two alike', () => {
    const labels = list().map((setting) => setting.label);
    expect(new Set(labels).size).toBe(6);
    for (const setting of list()) expect(setting.label).toMatch(/^Epson pen button, (Teach|Prep): /);
  });
});
