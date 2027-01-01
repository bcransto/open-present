const HEX_COLOR = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;

/**
 * What a color in a lesson may be: `#` and six hex digits, in capitals or
 * small letters, or eight, where the last two make it see-through. This is
 * the one rule. Reading a lesson asks it of every color an object has, and
 * of the color on a stretch of a text box's words, which is held to be what
 * the box's own color may be and nothing else.
 */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

/**
 * True if two colors a lesson may hold are one color. Capitals and small
 * letters are the same digits, so a color is the same however it is
 * written. One that is see-through is not the one that is not.
 */
export function isSameColor(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase();
}
