import { describe, expect, it } from 'vitest';
import { about, contents, create, replace } from '../../../../src/addons/drive-link/drive';
import type { Fetch } from '../../../../src/addons/drive-link/drive';

type Asked = Parameters<Fetch>[1] & { url: string };
type Answer = Awaited<ReturnType<Fetch>>;

/** An answer from Drive. */
function answer(status: number, body: unknown = {}, headers: Record<string, string> = {}): Answer {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
    json: async () => {
      if (body instanceof Uint8Array) throw new Error('Not JSON.');
      return body;
    },
    arrayBuffer: async () => (body instanceof Uint8Array ? (body.slice().buffer as ArrayBuffer) : new ArrayBuffer(0)),
  };
}

/** A Drive that gives these answers in turn, and writes down what it was asked. */
function driveSaying(...answers: (Answer | Error)[]): { fetch: Fetch; asked: Asked[] } {
  const asked: Asked[] = [];
  return {
    asked,
    fetch: async (url, init) => {
      asked.push({ url, ...init });
      const next = answers.shift();
      if (!next) throw new Error(`Drive was asked more than was expected: ${url}`);
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

const CELLS = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1', modifiedTime: '2026-12-01T10:00:00Z', capabilities: { canEdit: true } };
const BYTES = new Uint8Array([80, 75, 3, 4]);

describe('asking Drive what a file is', () => {
  it('gives its name, its kind, what tells one saving from the next, and whether it may be saved', async () => {
    const drive = driveSaying(answer(200, CELLS));
    expect(await about('file-1', 'token', drive.fetch)).toEqual({
      kind: 'file',
      file: { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true },
    });
    const [asked] = drive.asked;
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
  const file = { id: 'file-1', mimeType: 'application/octet-stream' };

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
    expect(sent!.headers['Content-Type']).toBe('application/octet-stream');
  });

  it('sends it in one asking when Drive gives nowhere to send it', async () => {
    const drive = driveSaying(answer(200), answer(200, CELLS));
    expect(await replace(file, BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'saved' });
    expect(drive.asked[1]).toMatchObject({ method: 'PATCH', body: BYTES });
    expect(drive.asked[1]!.url).toContain('uploadType=media');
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
