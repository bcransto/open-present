/** A colour a control shows as a swatch, and the name on it. */
export interface NamedColour {
  value: string;
  name: string;
}

/** Strong colours, for text and outlines. */
export const STRONG_COLOURS: readonly NamedColour[] = [
  { value: '#1c2530', name: 'Ink' },
  { value: '#c0392b', name: 'Red' },
  { value: '#b35c00', name: 'Orange' },
  { value: '#1e7b34', name: 'Green' },
  { value: '#0b6e8f', name: 'Blue' },
  { value: '#6b3fa0', name: 'Purple' },
  { value: '#7a8490', name: 'Grey' },
  { value: '#ffffff', name: 'White' },
];

/** Pale colours, for filling a shape that has a label or sits over print. */
export const FILL_COLOURS: readonly NamedColour[] = [
  { value: '#d6ecf3', name: 'Pale blue' },
  { value: '#dff2e1', name: 'Pale green' },
  { value: '#fdf0c4', name: 'Pale yellow' },
  { value: '#fde2de', name: 'Pale red' },
  { value: '#e9e2f5', name: 'Pale purple' },
  { value: '#ffffff', name: 'White' },
  { value: '#7a8490', name: 'Grey' },
  { value: '#1c2530', name: 'Ink' },
];

const PICKED_COLOUR = /^#[0-9a-f]{6}$/;

/** What such a colour is, in words for whoever gave one that is not. */
export const A_PICKED_COLOUR = 'a colour as the app gives one: # and six hex digits in small letters, such as #c0392b';

/**
 * True for a colour as a colour control gives one: `#` and six hex digits,
 * in small letters. Every swatch above is one, and so is whatever Another
 * colour hands over, which is any colour at all, written that way by Chrome.
 *
 * A lesson file can hold more: capitals, and two more digits that make a
 * colour see-through. Only the pen's highlighter is made see-through, and
 * that is one of the pen's own colours, which no colour control gives.
 */
export function isPickedColour(value: unknown): value is string {
  return typeof value === 'string' && PICKED_COLOUR.test(value);
}
