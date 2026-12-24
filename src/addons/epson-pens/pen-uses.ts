/**
 * What each use of the button on a pen's side does, which the teacher chooses.
 *
 * `pen-button.ts` and `pen-clicks.ts` tell the uses apart: a click, two
 * clicks, and a long press. What each of them does is a setting, set apart
 * for teaching and for preparing, and this is the one place that says which
 * setting a use goes by and what there is to choose from: it is given the
 * use as those two files say it, and gives the action. `index.ts` carries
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

/** A use of the button that the teacher gives an action to, as its setting is named by. */
export type ButtonUse = 'click' | 'twoClicks' | 'longPress';

/**
 * A use of the button as the files that tell the uses apart say it:
 * `pen-button.ts` says `long` for a long press, and `pen-clicks.ts` how many
 * clicks there were.
 */
export type Used = 'long' | 1 | 2;

const USE_OF: Record<Used, ButtonUse> = { 1: 'click', 2: 'twoClicks', long: 'longPress' };

/**
 * Every action, in the order the Settings screen lists them. None clears the
 * page or resets the lesson: a button knocked by a thumb must not be able to.
 */
const ACTIONS = [
  { value: 'nothing', label: 'Nothing' },
  { value: 'undo', label: 'Undo' },
  { value: 'redo', label: 'Redo' },
  { value: 'nextColour', label: 'That pen’s next color' },
  { value: 'swapPenAndSelect', label: 'Swap drawing tool and Select' },
  { value: 'nextPage', label: 'Next page' },
  { value: 'previousPage', label: 'Previous page' },
  { value: 'revealer', label: 'Revealer on or off' },
] as const satisfies readonly Choice<string>[];

/** What a use of the button can be set to do: one of the actions listed, and nothing else. */
export type PenAction = (typeof ACTIONS)[number]['value'];

/** What there is to choose from in a mode: the revealer is turned on and off only while teaching. */
const choicesIn = (mode: ButtonMode): readonly Choice<PenAction>[] => (mode === 'teach' ? ACTIONS : ACTIONS.filter((action) => action.value !== 'revealer'));

const MODE_SAID: Record<ButtonMode, string> = { teach: 'Teach', prep: 'Prep' };
const USE_SAID: Record<ButtonUse, string> = { click: 'click', twoClicks: 'two clicks', longPress: 'held for half a second' };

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
type ValueOf = <V extends SettingValue>(setting: Setting<V>) => V;

/** What a use of the button does in a mode, as the teacher has it set. */
export function penAction(used: Used, mode: ButtonMode, valueOf: ValueOf): PenAction {
  return valueOf(PEN_SETTINGS[mode][USE_OF[used]]);
}

/**
 * True if a click acts at once in a mode. Where two clicks do something, a
 * click has to wait to be known for single: see `pen-clicks.ts`. Where they
 * do nothing there is nothing to wait for.
 */
export function actsAtOnce(mode: ButtonMode, valueOf: ValueOf): boolean {
  return penAction(2, mode, valueOf) === 'nothing';
}
