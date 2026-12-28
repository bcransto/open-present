import { describe, expect, it } from 'vitest';
import { isWebAddress } from '../../../src/format';

describe('a web address a lesson may hold', () => {
  it.each([
    'https://example.com/',
    'https://example.com',
    'http://example.org/a/page?of=it#here',
    'https://example.com:8443/x',
    'https://www.youtube.com/watch?v=abc123&t=42s',
    'https://en.wikipedia.org/wiki/Énergie',
    'HTTPS://EXAMPLE.COM/',
  ])('is one of the web: %s', (address) => {
    expect(isWebAddress(address)).toBe(true);
  });

  it.each([
    ['a script', 'javascript:alert(1)'],
    ['a script in capitals', 'JavaScript:alert(1)'],
    ['a script after a space', ' javascript:alert(1)'],
    // It has a host, as a web address has, and is still a script: the scheme is what is asked, not the shape.
    ['a script written with a host', 'javascript://example.com/%0Aalert(1)'],
    ['data written with a host', 'data://example.com/text/html,hello'],
    ['a script broken by a tab, which a browser reads through', 'java\tscript:alert(1)'],
    ['a script broken by a line break', 'java\nscript:alert(1)'],
    ['data', 'data:text/html,<script>alert(1)</script>'],
    ['a file on this Mac', 'file:///etc/passwd'],
    ['a blob', 'blob:https://example.com/5e1f'],
    ['a page of the browser', 'about:blank'],
    ['a browser’s own page', 'chrome://settings'],
    ['mail', 'mailto:someone@example.com'],
    ['another app', 'vbscript:msgbox(1)'],
    ['a file transfer', 'ftp://example.com/file'],
    ['a socket', 'ws://example.com/'],
    ['a view of a page’s source', 'view-source:https://example.com/'],
    ['no scheme', 'example.com'],
    ['no scheme, two slashes', '//example.com/'],
    ['a path', '/a/page'],
    ['words', 'not an address'],
    ['nothing', ''],
    ['a scheme and nothing else', 'https://'],
    ['a host that cannot be', 'https://exa mple.com/'],
  ])('is not %s', (_what, address) => {
    expect(isWebAddress(address)).toBe(false);
  });

  it('is not anything but text', () => {
    for (const value of [null, undefined, 7, true, ['https://example.com/'], { href: 'https://example.com/' }]) expect(isWebAddress(value)).toBe(false);
  });
});
