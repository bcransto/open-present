import { describe, expect, it } from 'vitest';
import { forgetToken, forgetTokenOfOld, keepOpen, keepThen, keepToken, keptOpen, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { fakeTab } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true };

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

describe('the Drive file of the lesson in the tab', () => {
  it('is had back as it was kept, until it is kept no longer', () => {
    const tab = fakeTab();
    expect(keptOpen(tab)).toBeNull();
    keepOpen(tab, { file: FILE });
    expect(keptOpen(tab)).toEqual({ file: FILE });
    keepOpen(tab, null);
    expect(keptOpen(tab)).toBeNull();
  });

  it('says which file and nothing to do: a save to make when the page is back, as a tab of an earlier version kept there, is not read', () => {
    const tab = fakeTab();
    keepOpen(tab, { file: FILE });
    const [key] = [...tab.holds.keys()];
    tab.holds.set(key!, JSON.stringify({ file: FILE, saveOnReturn: true }));
    expect(keptOpen(tab)).toEqual({ file: FILE });
  });

  it('is not read from what is kept if that is not a whole file', () => {
    const tab = fakeTab();
    keepOpen(tab, { file: FILE });
    const [key] = [...tab.holds.keys()];
    for (const kept of ['not JSON', '{}', JSON.stringify({ file: { id: 'file-1', name: 'Cells.op' } }), JSON.stringify({ file: { ...FILE, id: 7 } })]) {
      tab.holds.set(key!, kept);
      expect(keptOpen(tab), kept).toBeNull();
    }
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
