import { describe, expect, it } from 'vitest';
import { forgetToken, forgetTokenOfOld, keepThen, keepToken, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { fakeTab } from './stand-ins';


describe('the token for Drive, kept in the tab', () => {
  it('is had back until a minute before Google said it ends, and not after', () => {
    const tab = fakeTab();
    expect(keptToken(tab)).toBeNull();
    keepToken(tab, 'a-token', 3600);
    expect(keptToken(tab)).toBe('a-token');
    tab.time += 3539_000;
    expect(keptToken(tab)).toBe('a-token');
    tab.time += 1000;
    expect(keptToken(tab)).toBeNull();
  });

  it('is gone once it is forgotten', () => {
    const tab = fakeTab();
    keepToken(tab, 'a-token', 3600);
    forgetToken(tab);
    expect(keptToken(tab)).toBeNull();
    expect([...tab.holds.keys()]).toEqual([]);
  });

  it('is not read from what is kept if that is not a token as this keeps one', () => {
    const tab = fakeTab();
    keepToken(tab, 'a-token', 3600);
    const [key] = [...tab.holds.keys()];
    for (const kept of ['not JSON', '"a-token"', JSON.stringify({ token: 7, until: tab.time + 1000 }), JSON.stringify({ token: 'a-token' })]) {
      tab.holds.set(key!, kept);
      expect(keptToken(tab), kept).toBeNull();
    }
  });

  it('of an earlier version, kept where every tab could read it, is taken away', () => {
    const tab = fakeTab();
    keepToken(tab, 'a-token', 3600);
    const [key] = [...tab.holds.keys()];
    tab.shared.set(key!, 'an old token');
    forgetTokenOfOld(tab);
    expect([...tab.shared.keys()]).toEqual([]);
    expect(keptToken(tab)).toBe('a-token');
  });
});

describe('what the page went to Google for', () => {
  it('is had back once, and then is kept no longer', () => {
    const tab = fakeTab();
    keepThen(tab, 'save');
    expect(takeThen(tab)).toBe('save');
    expect(takeThen(tab)).toBeNull();
  });

  it('is nothing, when the page went for nothing but to sign in, whatever was kept before', () => {
    const tab = fakeTab();
    keepThen(tab, 'open');
    keepThen(tab, undefined);
    expect(takeThen(tab)).toBeNull();
  });
});
