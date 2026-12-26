import { describe, expect, it } from 'vitest';
import { askedFor, namingFile } from '../../../../src/addons/drive-link/link';

describe('a Drive link', () => {
  it('names a Drive file by its ID', () => {
    expect(askedFor('?drive_id=1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq')).toEqual({ kind: 'file', id: '1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq' });
    expect(askedFor('drive_id=test')).toEqual({ kind: 'file', id: 'test' });
  });

  it('is read beside whatever else the address has', () => {
    expect(askedFor('?x=1&drive_id=abc_D-9&y=2')).toEqual({ kind: 'file', id: 'abc_D-9' });
  });

  it('is no link at all when the address has no drive_id', () => {
    expect(askedFor('')).toEqual({ kind: 'none' });
    expect(askedFor('?other=1')).toEqual({ kind: 'none' });
  });

  it('says so when what it gives is not an ID', () => {
    expect(askedFor('?drive_id=')).toEqual({ kind: 'not-an-id', given: '' });
    expect(askedFor('?drive_id=a/b')).toEqual({ kind: 'not-an-id', given: 'a/b' });
    expect(askedFor('?drive_id=%3Cb%3E')).toEqual({ kind: 'not-an-id', given: '<b>' });
  });

  it('allows the space a pasted link can pick up around the ID', () => {
    expect(askedFor('?drive_id=%20abc%20')).toEqual({ kind: 'file', id: 'abc' });
  });
});

/** The address Drive opens the app with. */
function fromDrive(state: unknown): string {
  return `?${new URLSearchParams({ state: typeof state === 'string' ? state : JSON.stringify(state) })}`;
}

describe('what Google Drive opens the app with', () => {
  it('names the file chosen with Open with, and who chose it', () => {
    expect(askedFor(fromDrive({ ids: ['abc_D-9'], action: 'open', userId: '1234', resourceKeys: {} }))).toEqual({ kind: 'file', id: 'abc_D-9', account: '1234' });
    expect(askedFor(fromDrive({ ids: ['abc'], action: 'open' }))).toEqual({ kind: 'file', id: 'abc' });
  });

  it('opens the first of several files', () => {
    expect(askedFor(fromDrive({ ids: ['one', 'two'], action: 'open' }))).toMatchObject({ kind: 'file', id: 'one' });
  });

  it('is read before the app’s own link', () => {
    expect(askedFor(`${fromDrive({ ids: ['one'], action: 'open' })}&drive_id=two`)).toMatchObject({ id: 'one' });
  });

  it('says when a new lesson is asked for', () => {
    // As Google's guide to an app's New has it: https://developers.google.com/workspace/drive/api/guides/integrate-create
    expect(askedFor(fromDrive({ action: 'create', folderId: '0ADK06pfg', folderResourceKey: 'a-key', userId: '1234' }))).toEqual({ kind: 'new', folder: { id: '0ADK06pfg', key: 'a-key' }, account: '1234' });
    expect(askedFor(fromDrive({ action: 'create', folderId: 'f' }))).toEqual({ kind: 'new', folder: { id: 'f' } });
    // An empty key is none, and so is what could not be put in a request.
    for (const folderResourceKey of ['', 'a\nkey', 7]) expect(askedFor(fromDrive({ action: 'create', folderId: 'f', folderResourceKey }))).toEqual({ kind: 'new', folder: { id: 'f' } });
  });

  it('asks for a new lesson at the top of My Drive when it names no folder, and for nothing when what it names can be no folder', () => {
    expect(askedFor(fromDrive({ action: 'create', userId: '1234' }))).toEqual({ kind: 'new', folder: { id: 'root' }, account: '1234' });
    for (const folderId of ['', "f' or name != '", 'a/b', 7, {}]) expect(askedFor(fromDrive({ action: 'create', folderId, userId: '1234' })), String(folderId)).toEqual({ kind: 'not-understood' });
  });

  it('says when it names no file to open', () => {
    expect(askedFor(fromDrive('{not json'))).toEqual({ kind: 'not-understood' });
    expect(askedFor(fromDrive('null'))).toEqual({ kind: 'not-understood' });
    expect(askedFor(fromDrive({ action: 'open', ids: [] }))).toEqual({ kind: 'not-understood' });
    expect(askedFor(fromDrive({ action: 'open', ids: ['a/b'] }))).toEqual({ kind: 'not-understood' });
    expect(askedFor(fromDrive({ action: 'share', ids: ['abc'] }))).toEqual({ kind: 'not-understood' });
  });

  it('is taken off the address when the file is named the app’s own way', () => {
    expect(namingFile(`${fromDrive({ ids: ['one'], action: 'open' })}&x=1`, 'one')).toBe('?x=1&drive_id=one');
    expect(namingFile(fromDrive({ action: 'create' }), null)).toBe('');
  });
});

describe('the address naming a Drive file', () => {
  it('names the file, or none, and keeps the rest of the query', () => {
    expect(namingFile('', 'abc')).toBe('?drive_id=abc');
    expect(namingFile('?drive_id=old', 'new')).toBe('?drive_id=new');
    expect(namingFile('?drive_id=old', null)).toBe('');
    expect(namingFile('?a=1&drive_id=old', null)).toBe('?a=1');
  });
});
