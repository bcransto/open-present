/**
 * What each use of the button on a pen's side does, which the teacher chooses.
 *
 * `pen-button.ts` and `pen-clicks.ts` tell the uses apart: a click, two
 * clicks, and a long press. What each of them does is a setting, set apart
 * for teaching and for preparing, and this is the one place that says which
 * setting a use goes by and what there is to choose from. `index.ts` carries
 * the action out.
 *
 * Two things the button does are not settings, and are not here: held while
 * the pen is swept along it rubs out, and pressed part way through a stroke
 * it drops the stroke.
 *
 * Both pens go by the same settings, and each keeps a colour of its own. A
 * setting for one pen alone would be another name beside these, such as
 * `epson-pens.pen1.teach.click`: nothing here stands in its way.
 *
 * Nothing here touches the browser.
 */

import type { Choice, Setting, SettingValue } from '../../settings';

/**
 * The modes the button is set apart for. They are the session's own two, by
 * the same words, so that `session.mode` is given here as it is: were the app
 * to gain a third, giving it would no longer compile, and the button would
 * have to be given settings for it.
 */
export type ButtonMode = 'teach' | 'prep';

/** What a use of the button can be set to do. */
export type PenAction = 'nothing' | 'undo' | 'redo' | 'nextColour' | 'swapPenAndSelect' | 'nextPage' | 'previousPage' | 'revealer';

/** A use of the button that the teacher gives an action to. */
export type ButtonUse = 'click' | 'twoClicks' | 'longPress';

/**
 * Every action, in the order the Settings screen lists them. None clears the
 * page or resets the lesson: a button knocked by a thumb must not be able to.
 */
const ACTIONS: readonly Choice<PenAction>[] = [
  { value: 'nothing', label: 'Nothing' },
  { value: 'undo', label: 'Undo' },
  { value: 'redo', label: 'Redo' },
  { value: 'nextColour', label: 'Next colour' },
  { value: 'swapPenAndSelect', label: 'Swap Pen and Select' },
  { value: 'nextPage', label: 'Next page' },
  { value: 'previousPage', label: 'Previous page' },
  { value: 'revealer', label: 'Revealer on or off' },
];

/** What there is to choose from in a mode: the revealer is turned on and off only while teaching. */
const choicesIn = (mode: ButtonMode): readonly Choice<PenAction>[] => (mode === 'teach' ? ACTIONS : ACTIONS.filter((action) => action.value !== 'revealer'));

const MODE_SAID: Record<ButtonMode, string> = { teach: 'Teach', prep: 'Prep' };
const USE_SAID: Record<ButtonUse, string> = { click: 'click', twoClicks: 'two clicks', longPress: 'long press' };

function setting(mode: ButtonMode, use: ButtonUse, byDefault: PenAction): Setting<PenAction> {
  return {
    name: `epson-pens.${mode}.${use}`,
    label: `Epson pen button, ${MODE_SAID[mode]}: ${USE_SAID[use]}`,
    choices: choicesIn(mode),
    default: byDefault,
  };
}

/** The setting each use goes by in each mode. The defaults are what the button did before it could be chosen. */
export const PEN_SETTINGS: Record<ButtonMode, Record<ButtonUse, Setting<PenAction>>> = {
  teach: {
    click: setting('teach', 'click', 'nextColour'),
    twoClicks: setting('teach', 'twoClicks', 'swapPenAndSelect'),
    longPress: setting('teach', 'longPress', 'undo'),
  },
  prep: {
    click: setting('prep', 'click', 'undo'),
    twoClicks: setting('prep', 'twoClicks', 'nothing'),
    longPress: setting('prep', 'longPress', 'swapPenAndSelect'),
  },
};

/** Every setting of the button's, in the order the Settings screen lists them: teaching first, as that is where the pens are most used. */
export const PEN_SETTINGS_LISTED: readonly Setting[] = [
  PEN_SETTINGS.teach.click,
  PEN_SETTINGS.teach.twoClicks,
  PEN_SETTINGS.teach.longPress,
  PEN_SETTINGS.prep.click,
  PEN_SETTINGS.prep.twoClicks,
  PEN_SETTINGS.prep.longPress,
];

/** Reads a setting as it is now: `Host.settingValue`. */
export type ValueOf = <V extends SettingValue>(setting: Setting<V>) => V;

/** What a use of the button does in a mode, as the teacher has it set. */
export function penAction(use: ButtonUse, mode: ButtonMode, valueOf: ValueOf): PenAction {
  return valueOf(PEN_SETTINGS[mode][use]);
}

/**
 * True if a click acts at once in a mode. Where two clicks do something, a
 * click has to wait to be known for single: see `pen-clicks.ts`. Where they
 * do nothing there is nothing to wait for.
 */
export function actsAtOnce(mode: ButtonMode, valueOf: ValueOf): boolean {
  return penAction('twoClicks', mode, valueOf) === 'nothing';
}
