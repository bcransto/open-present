/**
 * The app's own settings. What each may be and which it starts as are the model's to say: here each is given a name
 * to be kept by and words for the Settings screen. An add-on's settings are its own, added while it is on.
 */

import { DEFAULT_TEXT_BOX_SHARE, TEXT_BOX_SHARES } from '../model';
import type { Setting } from '.';

/** How much of its page's width a text box made by a click with the Text tool is given. */
export const NEW_TEXT_BOX_WIDTH: Setting<number> = {
  name: 'text.newBoxWidth',
  label: 'Width of a new text box',
  choices: TEXT_BOX_SHARES.map(({ value, name }) => ({ value, label: name })),
  default: DEFAULT_TEXT_BOX_SHARE,
};

/** Every setting of the app's own, in the order the Settings screen lists them. */
export const CORE_SETTINGS: readonly Setting[] = [NEW_TEXT_BOX_WIDTH];
