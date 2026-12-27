import { describe, expect, it } from 'vitest';
import { isWebAddress } from '../../../src/format';
import { linkFrom } from '../../../src/model';

describe('a web link as it is typed', () => {
  it.each([
    ['https://example.com/a', 'https://example.com/a'],
    ['http://example.com', 'http://example.com'],
    ['HTTPS://Example.com/Page', 'HTTPS://Example.com/Page'],
    ['  https://example.com/a  ', 'https://example.com/a'],
  ])('is kept as typed when it starts with https or http: %s', (typed, address) => {
    expect(linkFrom(typed)).toEqual({ ok: true, address });
  });

  it.each([
    ['example.com', 'https://example.com'],
    ['www.youtube.com/watch?v=abc123', 'https://www.youtube.com/watch?v=abc123'],
    ['example.com:8080/a', 'https://example.com:8080/a'],
    ['localhost:5173', 'https://localhost:5173'],
    ['  phet.colorado.edu/en/simulations  ', 'https://phet.colorado.edu/en/simulations'],
  ])('is given https:// when it is typed without either: %s', (typed, address) => {
    expect(linkFrom(typed)).toEqual({ ok: true, address });
  });

  const ONLY_THE_WEB = 'Only a web address can be opened: one that starts with https:// or http://.';
  const NOT_AN_ADDRESS = 'That is not a web address.';

  it.each([
    ['javascript:alert(1)', ONLY_THE_WEB],
    ['JAVASCRIPT:alert(1)', ONLY_THE_WEB],
    ['data:text/html,<b>hello</b>', ONLY_THE_WEB],
    ['file:///Users/someone/secret.txt', ONLY_THE_WEB],
    ['mailto:someone@example.com', ONLY_THE_WEB],
    ['ftp://example.com/file', ONLY_THE_WEB],
    ['about:blank', ONLY_THE_WEB],
    ['java\tscript:alert(1)', NOT_AN_ADDRESS],
    ['not an address', NOT_AN_ADDRESS],
    ['https://', NOT_AN_ADDRESS],
    ['', 'Type a web address, such as example.com.'],
    ['   ', 'Type a web address, such as example.com.'],
  ])('is refused, with why: %s', (typed, why) => {
    expect(linkFrom(typed)).toEqual({ ok: false, why });
  });

  it('gives nothing that a lesson would not hold, whatever is typed', () => {
    const typed = ['javascript:1', 'javascript:alert(1)//example.com', 'x:1/javascript:alert(1)', '//example.com', '\\\\example.com', 'https:example.com', 'h\nttps://example.com', 'data:1', '@example.com', '#', '?', 'a b', '[::1]', '%00'];
    for (const each of typed) {
      const made = linkFrom(each);
      if (made.ok) expect(isWebAddress(made.address), each).toBe(true);
    }
  });
});
