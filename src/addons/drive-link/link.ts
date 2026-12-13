/**
 * What a Drive link says: the `?drive_id=` in the page's address.
 *
 * Nothing here uses the browser, so the unit tests run it as it is.
 */

/** What the address asks for: no Drive file, a file by its ID, or an ID that is not one. */
export type Asked = { kind: 'none' } | { kind: 'file'; id: string } | { kind: 'not-an-id'; given: string };

// A Drive file's ID is letters, digits, `-` and `_`, as in 1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq.
const AN_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Reads the Drive file a page's address asks for.
 *
 * @param search the address's query, `location.search`, with or without its `?`
 */
export function askedFor(search: string): Asked {
  const given = new URLSearchParams(search).get('drive_id');
  if (given === null) return { kind: 'none' };
  const id = given.trim();
  return AN_ID.test(id) ? { kind: 'file', id } : { kind: 'not-an-id', given };
}
