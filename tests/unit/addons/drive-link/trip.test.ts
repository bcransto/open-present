import { describe, expect, it } from 'vitest';
import { keepAccount, keepNonce, keepOpen, keepThen, keptNonce, keptOpen } from '../../../../src/addons/drive-link/kept';
import { showInAddress, signIn, started } from '../../../../src/addons/drive-link/trip';
import { fakeTab } from './stand-ins';
import type { FakeTab } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true };

/** A tab that went to Google for a file, and is back with this after the `#`. */
function back(answer: Record<string, string>, driveId = 'file-1'): FakeTab {
  const tab = fakeTab();
  keepNonce(tab, 'a-nonce');
  tab.at.hash = `#${new URLSearchParams({ state: JSON.stringify({ nonce: 'a-nonce', driveId }), ...answer })}`;
  return tab;
}
const signedIn = { access_token: 'a-token', expires_in: '3600' };

describe('going to Google to sign in', () => {
  it('keeps a nonce in the tab and sends it, with the file to come back for, to come back to the app’s own address', () => {
    const tab = fakeTab();
    tab.at.pathname = '/open-present/index.html';
    signIn(tab, 'file-1');
    expect(keptNonce(tab)).toBe('a-nonce');
    const sent = new URL(tab.left[0]!);
    expect(JSON.parse(sent.searchParams.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
    expect(sent.searchParams.get('redirect_uri')).toBe('https://app.example/open-present/');
    expect(sent.searchParams.get('prompt')).toBeNull();
  });

  it('names the account Drive said chose the file, unless Google is to ask which', () => {
    const tab = fakeTab();
    keepAccount(tab, '108');
    signIn(tab, 'file-1');
    expect(new URL(tab.left[0]!).searchParams.get('login_hint')).toBe('108');
    signIn(tab, 'file-1', true);
    expect(new URL(tab.left[1]!).searchParams.get('login_hint')).toBeNull();
    expect(new URL(tab.left[1]!).searchParams.get('prompt')).toBe('select_account');
  });

  it('keeps what was asked for from the File menu, and keeps nothing of an earlier asking when there is none now', () => {
    /** What a page back from Google signed in finds was asked for. */
    const found = (tab: FakeTab) => {
      tab.at.hash = `#${new URLSearchParams({ state: JSON.stringify({ nonce: 'a-nonce', driveId: '' }), ...signedIn })}`;
      return started(tab).then;
    };
    const tab = fakeTab();
    signIn(tab, '', false, 'save');
    expect(found(tab)).toBe('save');
    signIn(tab, '', false, 'open');
    signIn(tab, 'file-1');
    expect(found(tab)).toBeNull();
  });
});

describe('what a page finds as it starts', () => {
  it('back from Google signed in, is the token and the file it went for, and the address is left as the file’s link with no token in it', () => {
    const tab = back(signedIn);
    tab.at.search = '?kept=1';
    expect(started(tab).returned).toEqual({ kind: 'signed-in', token: 'a-token', seconds: 3600, driveId: 'file-1' });
    expect(tab.at).toMatchObject({ search: '?kept=1&drive_id=file-1', hash: '' });
  });

  it('back from Google, keeps the nonce no longer, so that the same answer shown to the tab again is not taken', () => {
    const tab = back(signedIn);
    const answer = tab.at.hash;
    started(tab);
    expect(keptNonce(tab)).toBeNull();
    tab.at.hash = answer;
    expect(started(tab).returned).toEqual({ kind: 'not-asked' });
  });

  it('back from Google refused, says so with the file, and does not keep the nonce either', () => {
    const tab = back({ error: 'access_denied' });
    expect(started(tab).returned).toEqual({ kind: 'refused', error: 'access_denied', driveId: 'file-1' });
    expect(keptNonce(tab)).toBeNull();
    expect(tab.at).toMatchObject({ search: '?drive_id=file-1', hash: '' });
  });

  it('with an answer the tab did not ask for, takes the token off the address and leaves the rest of it alone', () => {
    const tab = back(signedIn);
    keepNonce(tab, 'another-nonce');
    tab.at.search = '?drive_id=file-9';
    expect(started(tab)).toEqual({ returned: { kind: 'not-asked' }, then: null, asked: null });
    expect(tab.at).toMatchObject({ search: '?drive_id=file-9', hash: '' });
  });

  it('takes what was asked for from the File menu, once', () => {
    const tab = back(signedIn, '');
    keepThen(tab, 'open');
    expect(started(tab).then).toBe('open');
    expect(started(tab).then).toBeNull();
  });

  it('not back from Google, is what the address asks for', () => {
    const tab = fakeTab();
    tab.at.search = '?drive_id=file-1';
    expect(started(tab)).toEqual({ returned: { kind: 'none' }, then: null, asked: { kind: 'file', id: 'file-1' } });
    expect(tab.at.search).toBe('?drive_id=file-1');
  });
});

describe('what the tab kept of a lesson it had from Drive, as a page starts', () => {
  /** A tab that kept the lesson of file-1, at this address. */
  const keeping = (search: string): FakeTab => {
    const tab = fakeTab();
    keepOpen(tab, { file: FILE });
    tab.at.search = search;
    return tab;
  };
  const after = (tab: FakeTab) => {
    started(tab);
    return keptOpen(tab);
  };

  it('is kept under that lesson’s own link, and when the page is back from Google for that lesson', () => {
    expect(after(keeping('?drive_id=file-1'))).toEqual({ file: FILE });
    const returning = back(signedIn);
    keepOpen(returning, { file: FILE, saveOnReturn: true });
    expect(after(returning)).toEqual({ file: FILE, saveOnReturn: true });
    const refused = back({ error: 'access_denied' });
    keepOpen(refused, { file: FILE });
    expect(after(refused)).toEqual({ file: FILE });
  });

  // The lesson the browser brings back into the window may then be another, and is never to be taken for the Drive file's.
  it('is dropped under an address that names no lesson, or another, or is not a link at all', () => {
    expect(after(keeping(''))).toBeNull();
    expect(after(keeping('?drive_id=file-2'))).toBeNull();
    expect(after(keeping('?drive_id=not%20an%20id'))).toBeNull();
    expect(after(keeping(`?state=${encodeURIComponent(JSON.stringify({ action: 'create' }))}`))).toBeNull();
  });

  it('is dropped when the page is back from Google for another lesson, or for none, or with an answer it did not ask for', () => {
    const other = back(signedIn, 'file-2');
    keepOpen(other, { file: FILE });
    expect(after(other)).toBeNull();
    const none = back(signedIn, '');
    keepOpen(none, { file: FILE });
    expect(after(none)).toBeNull();
    const notAsked = back(signedIn);
    keepNonce(notAsked, 'another-nonce');
    keepOpen(notAsked, { file: FILE });
    notAsked.at.search = '?drive_id=file-1';
    expect(after(notAsked)).toBeNull();
  });
});

describe('the Drive file’s link in the address', () => {
  it('is put there, changed and taken off, leaving the rest of the address as it is', () => {
    const tab = fakeTab();
    tab.at.search = '?kept=1';
    tab.at.hash = '#here';
    showInAddress(tab, 'file-1');
    expect(tab.at).toMatchObject({ search: '?kept=1&drive_id=file-1', hash: '#here' });
    showInAddress(tab, null);
    expect(tab.at).toMatchObject({ search: '?kept=1', hash: '#here' });
  });
});
