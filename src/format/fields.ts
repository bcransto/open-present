/**
 * Something read from a file or from text, before anything is known of it but that it is a thing with named
 * fields: not a list, a number, a word or nothing.
 */
export type Fields = Record<string, unknown>;

/** True for a thing with named fields. A list is not one, and nor is `null`. */
export function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
