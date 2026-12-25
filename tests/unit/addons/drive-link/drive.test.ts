import { describe, expect, it, vi } from 'vitest';
import { about, contentHash, contents, create, replace, timeToSend } from '../../../../src/addons/drive-link/drive';
import { answer, driveSaying } from './stand-ins';

const CELLS = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1', modifiedTime: '2026-12-01T10:00:00Z', capabilities: { canEdit: true } };
const BYTES = new Uint8Array([80, 75, 3, 4]);

describe('asking Drive what a file is', () => {
  it('gives its name, its kind, what tells one saving from the next, whether it may be saved, and whether it is in the trash', async () => {
    const drive = driveSaying(answer(200, CELLS), answer(200, { ...CELLS, trashed: true }));
    expect(await about('file-1', 'token', drive.fetch)).toEqual({
      kind: 'file',
      file: { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true, trashed: false, sha256: null },
    });
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { trashed: true } });
    const [asked] = drive.asked;
    // Drive says whether a file is in the trash only when it is asked.
    expect(new URL(asked!.url).searchParams.get('fields')!.split(',')).toContain('trashed');
    expect(asked!.url).toContain('https://www.googleapis.com/drive/v3/files/file-1?');
    expect(asked!.url).toContain('supportsAllDrives=true');
    expect(asked!.headers.Authorization).toBe('Bearer token');
  });

  it('tells savings apart by when the file was changed, if Drive numbers no revisions', async () => {
    const drive = driveSaying(answer(200, { ...CELLS, headRevisionId: undefined }));
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { revision: '2026-12-01T10:00:00Z' } });
  });

  it('believes Drive when it says the file may not be changed', async () => {
    const drive = driveSaying(answer(200, { ...CELLS, capabilities: { canEdit: false } }), answer(200, { ...CELLS, capabilities: undefined }));
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { canEdit: false } });
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { canEdit: true } });
  });

  it('says when there is no such file, the token has ended, or Drive says no', async () => {
    const drive = driveSaying(answer(404), answer(401), answer(403, { error: { message: 'Rate limit exceeded.' } }), answer(500), new Error('offline'), answer(200, { kind: 'x' }));
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'not-found' });
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'signed-out' });
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'failed', message: 'Rate limit exceeded.' });
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'failed', message: 'Google Drive said no (500).' });
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'failed', message: 'Google Drive could not be reached.' });
    expect(await about('file-1', 'token', drive.fetch)).toEqual({ kind: 'failed', message: 'Google Drive gave an answer that was not a file.' });
  });
});

describe('fetching what is in a Drive file', () => {
  it('gives its bytes', async () => {
    const drive = driveSaying(answer(200, BYTES));
    expect(await contents('file-1', 'token', drive.fetch)).toEqual({ kind: 'bytes', bytes: BYTES });
    expect(drive.asked[0]!.url).toContain('/files/file-1?alt=media');
  });

  it('says when Drive will not give it', async () => {
    const drive = driveSaying(answer(404), answer(401));
    expect(await contents('file-1', 'token', drive.fetch)).toEqual({ kind: 'not-found' });
    expect(await contents('file-1', 'token', drive.fetch)).toEqual({ kind: 'signed-out' });
  });
});

describe('saving over a Drive file', () => {
  // Not the kind a lesson is made as, so that what is sent is seen to be the file's own kind and not that one.
  const file = { id: 'file-1', mimeType: 'application/zip' };

  it('asks Drive where to send it, sends it there, and gives the file as it is now', async () => {
    const drive = driveSaying(answer(200, {}, { Location: 'https://upload.example/session-1' }), answer(200, { ...CELLS, headRevisionId: 'rev-2' }));
    expect(await replace(file, BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'saved', file: { id: 'file-1', revision: 'rev-2' } });
    const [start, sent] = drive.asked;
    expect(start!.method).toBe('PATCH');
    expect(start!.url).toContain('https://www.googleapis.com/upload/drive/v3/files/file-1?');
    expect(start!.url).toContain('uploadType=resumable');
    expect(start!.headers['X-Upload-Content-Length']).toBe('4');
    expect(start!.body).toBeUndefined();
    expect(sent).toMatchObject({ url: 'https://upload.example/session-1', method: 'PUT', body: BYTES });
    // As the kind Drive took the file for, said at both steps, so that the file stays what it was.
    expect(start!.headers['X-Upload-Content-Type']).toBe('application/zip');
    expect(sent!.headers['Content-Type']).toBe('application/zip');
  });

  it('sends it in one asking when Drive gives nowhere to send it, as the kind Drive took the file for', async () => {
    const drive = driveSaying(answer(200), answer(200, CELLS));
    expect(await replace(file, BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'saved' });
    expect(drive.asked[1]).toMatchObject({ method: 'PATCH', body: BYTES });
    expect(drive.asked[1]!.url).toContain('uploadType=media');
    expect(drive.asked[1]!.headers['Content-Type']).toBe('application/zip');
  });

  it('says when Drive would not take it, at either step', async () => {
    const refused = driveSaying(answer(403, { error: { message: 'The user does not have sufficient permissions for this file.' } }));
    expect(await replace(file, BYTES, 'token', refused.fetch)).toEqual({ kind: 'failed', message: 'The user does not have sufficient permissions for this file.' });
    const ended = driveSaying(answer(200, {}, { Location: 'https://upload.example/session-1' }), answer(401));
    expect(await replace(file, BYTES, 'token', ended.fetch)).toEqual({ kind: 'signed-out' });
    const gone = driveSaying(answer(404));
    expect(await replace(file, BYTES, 'token', gone.fetch)).toEqual({ kind: 'not-found' });
  });
});

describe('making a new file in a Drive folder', () => {
  const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);

  it('tells Drive its name and folder, sends it where Drive says, and gives the file as it is now', async () => {
    const drive = driveSaying(answer(200, {}, { Location: 'https://upload.example/session-2' }), answer(200, { ...CELLS, id: 'file-2', name: 'Atoms.op' }));
    expect(await create('Atoms.op', 'folder-1', BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'saved', file: { id: 'file-2', name: 'Atoms.op' } });
    const [start, sent] = drive.asked;
    expect(start!.method).toBe('POST');
    expect(start!.url).toContain('https://www.googleapis.com/upload/drive/v3/files?');
    expect(start!.url).toContain('uploadType=resumable');
    expect(start!.url).toContain('supportsAllDrives=true');
    expect(start!.headers['Content-Type']).toBe('application/json; charset=UTF-8');
    expect(JSON.parse(text(start!.body))).toEqual({ name: 'Atoms.op', parents: ['folder-1'] });
    expect(sent).toMatchObject({ url: 'https://upload.example/session-2', method: 'PUT', body: BYTES });
  });

  it('sends the file and its name together when Drive gives nowhere to send it', async () => {
    const drive = driveSaying(answer(200), answer(200, CELLS));
    expect(await create('Atoms.op', 'folder-1', BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'saved' });
    const sent = drive.asked[1]!;
    expect(sent.url).toContain('uploadType=multipart');
    const boundary = /boundary=(.+)$/.exec(sent.headers['Content-Type']!)![1]!;
    const parts = text(sent.body).split(`--${boundary}`);
    expect(parts).toHaveLength(4);
    expect(parts[1]).toContain('{"name":"Atoms.op","parents":["folder-1"]}');
    expect(parts[2]!.endsWith(`\r\n\r\n${text(BYTES)}\r\n`)).toBe(true);
    expect(parts[3]).toBe('--');
  });

  it('says when Drive would not make it', async () => {
    const refused = driveSaying(answer(403, { error: { message: 'Insufficient permissions for the specified parent.' } }));
    expect(await create('Atoms.op', 'folder-1', BYTES, 'token', refused.fetch)).toEqual({ kind: 'failed', message: 'Insufficient permissions for the specified parent.' });
    const ended = driveSaying(answer(401));
    expect(await create('Atoms.op', 'folder-1', BYTES, 'token', ended.fetch)).toEqual({ kind: 'signed-out' });
  });
});

describe('a request that Drive does not answer', () => {
  /** A Drive that takes what it is asked and says nothing, until the asking is given up. */
  const silent = (): { fetch: Parameters<typeof about>[2]; asked: number; givenUp: number } => {
    const drive = {
      asked: 0,
      givenUp: 0,
      fetch: ((_url, init) => {
        drive.asked += 1;
        return new Promise((_resolve, reject) =>
          init.signal!.addEventListener('abort', () => {
            drive.givenUp += 1;
            reject(new Error('aborted'));
          }),
        );
      }) as Parameters<typeof about>[2],
    };
    return drive;
  };

  it('is given up after half a minute, and is one that failed, with the way out said', async () => {
    vi.useFakeTimers();
    try {
      const drive = silent();
      const asking = about('file-1', 'token', drive.fetch);
      await vi.advanceTimersByTimeAsync(29_000);
      expect(drive.givenUp).toBe(0);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await asking).toEqual({ kind: 'failed', message: 'Google Drive did not answer in time. Save can be pressed again.' });
      expect(drive.givenUp).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is given longer when it sends a file, by the time the file takes over a slow link', async () => {
    expect(timeToSend(0)).toBe(30_000);
    expect(timeToSend(2_000_000)).toBe(70_000);
    vi.useFakeTimers();
    try {
      // Drive says where to send the file, and then says nothing of the 2 megabytes sent there.
      const drive = silent();
      const first = answer(200, {}, { Location: 'https://upload.example/session-1' });
      const fetch: typeof drive.fetch = (url, init) => (init.method === 'PATCH' ? Promise.resolve(first) : drive.fetch(url, init));
      const saving = replace({ id: 'file-1', mimeType: 'application/zip' }, new Uint8Array(2_000_000), 'token', fetch);
      await vi.advanceTimersByTimeAsync(69_000);
      expect(drive.givenUp).toBe(0);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await saving).toMatchObject({ kind: 'failed' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not given up once Drive has answered, however long after', async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const found = await about('file-1', 'token', async (_url, init) => {
        signal = init.signal;
        return answer(200, CELLS);
      });
      await vi.advanceTimersByTimeAsync(120_000);
      expect(found.kind).toBe('file');
      expect(signal!.aborted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('what tells exactly what is in a file', () => {
  it('is the SHA-256 of its bytes, as Drive gives it for a file', async () => {
    expect(await contentHash(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const drive = driveSaying(answer(200, { ...CELLS, sha256Checksum: 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD' }));
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' } });
  });
});
