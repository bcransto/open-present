/**
 * What a web link in a lesson may be: an address of the web, over `https` or
 * `http`, and nothing else. A lesson can come from anyone, and a link is
 * opened by a tap, so one that would run a script (`javascript:`), show what
 * it carries itself (`data:`), or open a file on this Mac (`file:`) is no
 * link at all. This is the one rule. Reading a lesson asks it, and so does
 * whatever makes a link: `linkFrom` in `src/model/link.ts`, which the Action
 * controls and the command line tool's step go by.
 *
 * It goes by what a browser would make of the text, and not by how the text
 * starts: a browser reads through a tab or a line break in the middle of a
 * scheme, and past a space before it.
 */
export function isWebAddress(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  let address: URL;
  try {
    address = new URL(value);
  } catch {
    return false;
  }
  return (address.protocol === 'https:' || address.protocol === 'http:') && address.hostname !== '';
}
