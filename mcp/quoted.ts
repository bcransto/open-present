/**
 * A value a caller sent, as it is written into the log: cut to a length, and
 * quoted as JSON, with the two separators JSON leaves as they are escaped too,
 * so that nothing in it can end the line and begin one of its own.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
/** The line and paragraph separators, made from their codes: in the source as they are, either would end the line it is on. */
const SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g');

export function quoted(value: unknown, most = 200): string {
  return JSON.stringify(String(value).slice(0, most)).replace(SEPARATORS, (separator) => `\\u${separator.charCodeAt(0).toString(16)}`);
}
