/**
 * The app's own settings. What each may be and which it starts as are the model's to say: here each is given a name
 * to be kept by and words for the Settings screen. An add-on's settings are its own, added while it is on.
 */

import { DEFAULT_ERASER, DEFAULT_TEXT_BOX_SHARE, ERASER_SIZES, TEXT_BOX_SHARES } from '../model';
import type { Setting } from '.';

/** How much of its page's width a text box made by a click with the Text tool is given. */
export const NEW_TEXT_BOX_WIDTH: Setting<number> = {
  name: 'text.newBoxWidth',
  label: 'Width of a new text box',
  choices: TEXT_BOX_SHARES.map(({ value, name }) => ({ value, label: name })),
  default: DEFAULT_TEXT_BOX_SHARE,
};

/**
 * How far the eraser reaches from its middle, in both modes and whoever holds it. Its own buttons, beside the tools
 * and in the controls, change this setting.
 */
export const ERASER_SIZE: Setting<number> = {
  name: 'eraser.size',
  label: 'Size of the eraser',
  choices: ERASER_SIZES.map(({ value, name }) => ({ value, label: name })),
  default: DEFAULT_ERASER,
};

/** Every setting of the app's own, in the order the Settings screen lists them. */
export const CORE_SETTINGS: readonly Setting[] = [NEW_TEXT_BOX_WIDTH, ERASER_SIZE];
