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

describe('the address naming a Drive file', () => {
  it('names the file, or none, and keeps the rest of the query', () => {
    expect(namingFile('', 'abc')).toBe('?drive_id=abc');
    expect(namingFile('?drive_id=old', 'new')).toBe('?drive_id=new');
    expect(namingFile('?drive_id=old', null)).toBe('');
    expect(namingFile('?a=1&drive_id=old', null)).toBe('?a=1');
  });
});
