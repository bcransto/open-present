import { isWebAddress } from '../format';

/** A web link made of what was typed, or why none can be: `why` is fit to show. */
export type LinkTyped = { ok: true; address: string } | { ok: false; why: string };

/**
 * The start of an address that names a scheme, such as `https:` or
 * `mailto:`. A name and a port, `example.com:8080`, starts the same way and
 * names none, so a colon with only a port after it is not taken for one.
 */
const NAMES_A_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i;

/**
 * The web link that typing an address gives, as the Action controls' address
 * box and the command line tool's step both ask. One typed with no scheme is
 * given `https://`, as a browser's own address bar gives it. Whatever comes
 * of that is a link only if a lesson may hold it, which is the format's one
 * rule to say: `isWebAddress`. So nothing can be typed into a lesson that
 * opening the lesson would refuse.
 */
export function linkFrom(typed: string): LinkTyped {
  const trimmed = typed.trim();
  if (trimmed === '') return { ok: false, why: 'Type a web address, such as example.com.' };
  const namesAScheme = NAMES_A_SCHEME.test(trimmed);
  const address = namesAScheme ? trimmed : `https://${trimmed}`;
  if (isWebAddress(address)) return { ok: true, address };
  // A scheme that parsed and is not the web's is told apart from text that is no address at all.
  const ofAnotherKind = namesAScheme && URL.canParse(trimmed);
  return { ok: false, why: ofAnotherKind ? 'Only a web address can be opened: one that starts with https:// or http://.' : 'That is not a web address.' };
}
