/**
 * What the page's address asks of the app itself. `?new` asks for a new lesson, as from a bookmark. What an
 * add-on's address asks for is that add-on's to read.
 *
 * Nothing here uses the browser, so the unit tests run it as it is.
 */

const NEW = 'new';

/** @param search the address's query, `location.search` */
export function asksForNewLesson(search: string): boolean {
  return new URLSearchParams(search).has(NEW);
}

/** The query with the asking for a new lesson taken out, and its `?`, or `''` if nothing is left in it. */
export function withoutNewLesson(search: string): string {
  const query = new URLSearchParams(search);
  query.delete(NEW);
  const left = query.toString();
  return left === '' ? '' : `?${left}`;
}
