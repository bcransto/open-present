import { describe, expect, it } from 'vitest';
import { whereIs } from '../../../../src/addons/drive-link/drive';
import type { Fetch } from '../../../../src/addons/drive-link/drive';

type Item = { id: string; name: string; parents?: string[]; driveId?: string };

/** A Drive of these items, where `root` is My Drive, answering only to the token `good`. */
function drive(items: Item[], asked: string[] = []): Fetch {
  return async (url, init) => {
    const id = decodeURIComponent(new URL(url).pathname.split('/').pop()!);
    asked.push(id);
    const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
    if (init.headers.Authorization !== 'Bearer good') return reply(401, { error: { message: 'Invalid Credentials' } });
    const item = id === 'root' ? { id: 'top', name: 'My Drive' } : items.find((it) => it.id === id);
    return item ? reply(200, item) : reply(404, { error: { message: 'File not found' } });
  };
}

const MY_DRIVE: Item[] = [
  { id: 'lesson', name: 'sample_lesson.op', parents: ['folder'] },
  { id: 'folder', name: 'OpenPresent', parents: ['science'] },
  { id: 'science', name: 'Science', parents: ['top'] },
  { id: 'loose', name: 'loose.op', parents: ['top'] },
];

describe('where a Drive file is', () => {
  it('is its folders in My Drive, down to its own name', async () => {
    expect(await whereIs('lesson', 'good', drive(MY_DRIVE))).toEqual({ kind: 'my-drive', path: ['Science', 'OpenPresent', 'sample_lesson.op'] });
    expect(await whereIs('loose', 'good', drive(MY_DRIVE))).toEqual({ kind: 'my-drive', path: ['loose.op'] });
  });

  it('asks only for names and folders', async () => {
    const urls: string[] = [];
    const fetch = drive(MY_DRIVE);
    await whereIs('loose', 'good', async (url, init) => (urls.push(url), fetch(url, init)));
    for (const url of urls) expect(new URL(url).searchParams.get('fields')).toBe('id,name,parents,driveId');
  });

  it('is in no folder of My Drive when it was only shared with the teacher', async () => {
    const items = [{ id: 'shared', name: 'theirs.op' }];
    expect(await whereIs('shared', 'good', drive(items))).toEqual({ kind: 'not-in-my-drive', name: 'theirs.op' });
  });

  it('is in no folder of My Drive when its folder is someone else’s', async () => {
    const items = [{ id: 'shared', name: 'theirs.op', parents: ['unseen'] }];
    expect(await whereIs('shared', 'good', drive(items))).toEqual({ kind: 'not-in-my-drive', name: 'theirs.op' });
  });

  it('is in a shared drive, which is not followed', async () => {
    const asked: string[] = [];
    const items = [{ id: 'team', name: 'team.op', parents: ['x'], driveId: 'd1' }];
    expect(await whereIs('team', 'good', drive(items, asked))).toEqual({ kind: 'shared-drive', name: 'team.op' });
    expect(asked).toEqual(['team']);
  });

  it('is not found when Drive has no such file for the teacher', async () => {
    expect(await whereIs('nothing', 'good', drive(MY_DRIVE))).toEqual({ kind: 'not-found' });
  });

  it('needs the teacher to sign in again when the token is no good', async () => {
    expect(await whereIs('lesson', 'old', drive(MY_DRIVE))).toEqual({ kind: 'signed-out' });
  });

  it('says what Drive said when it says no', async () => {
    const fetch: Fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Insufficient Permission' } }) });
    expect(await whereIs('lesson', 'good', fetch)).toEqual({ kind: 'failed', message: 'Insufficient Permission' });
  });

  it('says when Drive could not be reached', async () => {
    const fetch: Fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await whereIs('lesson', 'good', fetch)).toEqual({ kind: 'failed', message: 'Google Drive could not be reached.' });
  });

  it('stops when the folders go round', async () => {
    const items = [
      { id: 'a', name: 'a.op', parents: ['b'] },
      { id: 'b', name: 'B', parents: ['c'] },
      { id: 'c', name: 'C', parents: ['b'] },
    ];
    expect(await whereIs('a', 'good', drive(items))).toMatchObject({ kind: 'failed' });
  });
});
