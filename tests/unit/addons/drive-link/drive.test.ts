import { describe, expect, it, vi } from 'vitest';
import { about, contentHash, contents, create, createOnce, hasFile, replace, timeToSend } from '../../../../src/addons/drive-link/drive';
import { answer, driveSaying } from './stand-ins';
import type { Answer } from './stand-ins';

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

describe('making a new file once, whatever becomes of Drive’s answer', () => {
  it('sends nothing to be made when Drive gives no ID to make it with', async () => {
    for (const said of [answer(200, {}), answer(200, { ids: [] }), answer(403, { error: { message: 'No.' } })]) {
      const drive = driveSaying(said);
      expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'failed' });
      expect(drive.asked).toHaveLength(1);
    }
  });

  it('that was not answered was not made if Drive has no file of the ID, and is not known if Drive does not say', async () => {
    const lost = [answer(200, { ids: ['new-id'] }), answer(200, {}, { Location: 'https://upload.example/session-1' }), new Error('lost')];
    expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', driveSaying(...lost, answer(404)).fetch)).toEqual({ kind: 'failed', message: 'Google Drive could not be reached.' });
    expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', driveSaying(...lost, answer(500)).fetch)).toEqual({ kind: 'not-known' });
    expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', driveSaying(...lost, answer(401)).fetch)).toEqual({ kind: 'not-known' });
    // Google's servers failing as the lesson is sent says no more of it than silence does.
    expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', driveSaying(...lost.slice(0, 2), answer(503), answer(500)).fetch)).toEqual({ kind: 'not-known' });
  });

  it('that Drive took with a reply that names no file is asked about by its ID, however the file was sent, and is not made again', async () => {
    const ids = answer(200, { ids: ['new-id'] });
    for (const start of [answer(200, {}, { Location: 'https://upload.example/session-1' }), answer(200, {})]) {
      const taken = driveSaying(ids, start, answer(200, {}), answer(200, { ...CELLS, id: 'new-id' }));
      expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', taken.fetch)).toMatchObject({ kind: 'saved', file: { id: 'new-id' } });
      expect(taken.asked.at(-1)!.url).toContain('/files/new-id?');
      expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', driveSaying(ids, start, answer(200, {}), answer(500)).fetch)).toEqual({ kind: 'not-known' });
    }
  });

  it('that Drive refused, or was not reached for before the lesson was sent, was not made, and Drive is not asked', async () => {
    for (const said of [[new Error('offline')], [answer(403)], [answer(200, {}, { Location: 'https://upload.example/session-1' }), answer(403)]]) {
      const drive = driveSaying(answer(200, { ids: ['new-id'] }), ...said);
      expect(await createOnce('Cells.op', { id: 'folder-1' }, BYTES, 'token', drive.fetch)).toMatchObject({ kind: 'failed' });
      expect(drive.asked).toHaveLength(1 + said.length);
    }
  });
});

describe('looking for a file of a name in a folder', () => {
  it('asks for that name in that folder, in a shared drive too, with what would end the name in the asking written so that it does not', async () => {
    const drive = driveSaying(answer(200, { files: [{ id: 'file-1' }] }), answer(200, { files: [] }));
    expect(await hasFile("Newton's \\ laws.op", { id: 'folder-1' }, 'token', drive.fetch)).toEqual({ kind: 'looked', has: true });
    expect(await hasFile('Cells.op', { id: 'root' }, 'token', drive.fetch)).toEqual({ kind: 'looked', has: false });
    const asked = drive.asked.map((each) => new URL(each.url).searchParams);
    expect(asked.map((query) => query.get('q'))).toEqual(["'folder-1' in parents and name = 'Newton\\'s \\\\ laws.op' and trashed = false", "'root' in parents and name = 'Cells.op' and trashed = false"]);
    expect([asked[0]!.get('supportsAllDrives'), asked[0]!.get('includeItemsFromAllDrives')]).toEqual(['true', 'true']);
  });
});

describe('a folder that Drive gave a key with', () => {
  it('has its key sent with each request that names it, however the file is sent, and with no other', async () => {
    const folder = { id: 'folder-1', key: '0-a_Key' };
    const file = answer(200, { id: 'new-id', name: 'Cells.op' });
    const keysSent = async (...answers: Answer[]): Promise<unknown[]> => {
      const drive = driveSaying(...answers);
      await createOnce('Cells.op', folder, BYTES, 'token', drive.fetch);
      return drive.asked.map((each) => each.headers['X-Goog-Drive-Resource-Keys']);
    };
    const ids = answer(200, { ids: ['new-id'] });
    expect(await keysSent(ids, answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), file)).toEqual([undefined, 'folder-1/0-a_Key', undefined]);
    expect(await keysSent(ids, answer(200, {}), file)).toEqual([undefined, 'folder-1/0-a_Key', 'folder-1/0-a_Key']);
    const looked = driveSaying(answer(200, { files: [] }));
    await hasFile('Cells.op', folder, 'token', looked.fetch);
    expect(looked.asked[0]!.headers['X-Goog-Drive-Resource-Keys']).toBe('folder-1/0-a_Key');
  });
});

describe('a request that Drive does not answer, or stops answering', () => {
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
  /**
   * A Drive whose answer comes in pieces, each after a wait in milliseconds, and then ends, or stops coming and
   * never ends. As in a browser, the reading of it fails when the asking is broken off.
   */
  const inPieces = (pieces: Array<[after: number, bytes: Uint8Array]>, then: 'ends' | 'stops'): Parameters<typeof about>[2] => async (_url, init): Promise<Answer> => ({
    ...answer(200),
    body: new ReadableStream<Uint8Array>({
      async start(controller) {
        init.signal!.addEventListener('abort', () => controller.error(new Error('aborted')));
        for (const [after, bytes] of pieces) {
          // Fixed wait (moved clock): the test moves the clock (`withClock`), so no time is sat through.
          await new Promise((soon) => setTimeout(soon, after));
          if (init.signal!.aborted) return;
          controller.enqueue(bytes);
        }
        if (then === 'ends') controller.close();
      },
    }),
  });
  /** Runs a test with the clock in its hands. */
  const withClock = async (test: () => Promise<void>): Promise<void> => {
    vi.useFakeTimers();
    try {
      await test();
    } finally {
      vi.useRealTimers();
    }
  };
  const NO_ANSWER = { kind: 'failed', message: 'Google Drive did not answer in time.' };
  const TOO_SLOW = { kind: 'failed', message: 'Google Drive did not answer in the time a file of this size is given. The connection may be too slow for it.', mayBeDone: true };
  const STOPPED = { kind: 'failed', message: 'Google Drive stopped answering part way.' };
  const where = answer(200, {}, { Location: 'https://upload.example/session-1' });
  const file = { id: 'file-1', mimeType: 'application/zip' };
  const TWO_MEGABYTES = new Uint8Array(2_000_000);

  it('is given up after half a minute, and is one that failed', () =>
    withClock(async () => {
      const drive = silent();
      const asking = about('file-1', 'token', drive.fetch);
      await vi.advanceTimersByTimeAsync(29_000);
      expect(drive.givenUp).toBe(0);
      await vi.advanceTimersByTimeAsync(2000);
      // Said as it is of any request: what the teacher can do next is said by whatever was asking, for a lesson being opened or one being saved.
      expect(await asking).toEqual(NO_ANSWER);
      expect(drive.givenUp).toBe(1);
    }));

  it('is given longer when it sends a file, by the time the file takes over a slow link, and is then said to have been too slow, not to be tried again', () =>
    withClock(async () => {
      expect(timeToSend(0)).toBe(30_000);
      expect(timeToSend(2_000_000)).toBe(70_000);
      // Drive says where to send the file, and then says nothing of the 2 megabytes sent there.
      const drive = silent();
      const fetch: typeof drive.fetch = (url, init) => (init.method === 'PATCH' ? Promise.resolve(where) : drive.fetch(url, init));
      const saving = replace(file, TWO_MEGABYTES, 'token', fetch);
      await vi.advanceTimersByTimeAsync(69_000);
      expect(drive.givenUp).toBe(0);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await saving).toEqual(TOO_SLOW);
    }));

  // Each way a file is sent has the longer limit: a file of 2 megabytes sent with half a minute would fail on a slow link every time.
  for (const [how, send] of [
    ['a new file, sent where Drive says', (fetch) => create('Atoms.op', 'folder-1', TWO_MEGABYTES, 'token', (url, init) => (init.body === TWO_MEGABYTES ? fetch(url, init) : Promise.resolve(where)))],
    ['a new file, sent with its name when Drive gives nowhere to send it', (fetch) => create('Atoms.op', 'folder-1', TWO_MEGABYTES, 'token', (url, init) => (url.includes('uploadType=multipart') ? fetch(url, init) : Promise.resolve(answer(200))))],
    ['a file saved over, sent in one asking when Drive gives nowhere to send it', (fetch) => replace(file, TWO_MEGABYTES, 'token', (url, init) => (url.includes('uploadType=media') ? fetch(url, init) : Promise.resolve(answer(200))))],
  ] as Array<[string, (fetch: Parameters<typeof about>[2]) => Promise<unknown>]>) {
    it(`has the longer limit for ${how}`, () =>
      withClock(async () => {
        const drive = silent();
        const sending = send(drive.fetch);
        await vi.advanceTimersByTimeAsync(69_000);
        expect(drive.asked).toBe(1);
        expect(drive.givenUp).toBe(0);
        await vi.advanceTimersByTimeAsync(2000);
        expect(await sending).toEqual(TOO_SLOW);
      }));
  }

  it('is not given up once Drive has answered in full, however long after', () =>
    withClock(async () => {
      let signal: AbortSignal | undefined;
      const found = await about('file-1', 'token', async (_url, init) => {
        signal = init.signal;
        return answer(200, CELLS);
      });
      await vi.advanceTimersByTimeAsync(120_000);
      expect(found.kind).toBe('file');
      expect(signal!.aborted).toBe(false);
    }));

  it('is given up when the answer begins and then stops coming for half a minute, for a file being fetched and for any other answer', () =>
    withClock(async () => {
      for (const ask of [
        () => contents('file-1', 'token', inPieces([[1000, BYTES]], 'stops')),
        () => about('file-1', 'token', inPieces([[1000, new TextEncoder().encode('{"id":')]], 'stops')),
        // Nothing of it comes at all, though Drive began to answer.
        () => about('file-1', 'token', inPieces([], 'stops')),
      ]) {
        let ended: unknown = null;
        void ask().then((result) => (ended = result));
        await vi.advanceTimersByTimeAsync(29_000);
        expect(ended).toBeNull();
        await vi.advanceTimersByTimeAsync(3000);
        expect(ended).toEqual(STOPPED);
      }
    }));

  it('has half a minute for the first piece of its answer from when the answer begins, not from when it was asked', () =>
    withClock(async () => {
      // Drive takes twenty seconds to begin its answer, and twenty-five more to send the first of it: forty-five in all.
      const slow: Parameters<typeof about>[2] = async (url, init) => {
        // Fixed wait (moved clock): the test moves the clock (`withClock`), so no time is sat through.
        await new Promise((soon) => setTimeout(soon, 20_000));
        return inPieces([[25_000, new TextEncoder().encode(JSON.stringify(CELLS))]], 'ends')(url, init);
      };
      const asking = about('file-1', 'token', slow);
      await vi.advanceTimersByTimeAsync(46_000);
      expect(await asking).toMatchObject({ kind: 'file' });
    }));

  it('that sent a file has the longer limit only until Drive begins to answer: an answer that then stops is given up after half a minute', () =>
    withClock(async () => {
      const fetch: Parameters<typeof about>[2] = (url, init) => (init.method === 'PATCH' ? Promise.resolve(where) : inPieces([[1000, new Uint8Array([123])]], 'stops')(url, init));
      let ended: unknown = null;
      void replace(file, TWO_MEGABYTES, 'token', fetch).then((result) => (ended = result));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(ended).toBeNull();
      await vi.advanceTimersByTimeAsync(2000);
      expect(ended).toEqual({ ...STOPPED, mayBeDone: true });
    }));

  it('is not given up while a large file is still coming, however long the whole of it takes', () =>
    withClock(async () => {
      // A piece every twenty seconds for five minutes: never half a minute of silence.
      const pieces = Array.from({ length: 15 }, (_, piece): [number, Uint8Array] => [20_000, new Uint8Array([piece])]);
      const fetching = contents('file-1', 'token', inPieces(pieces, 'ends'));
      await vi.advanceTimersByTimeAsync(301_000);
      expect(await fetching).toEqual({ kind: 'bytes', bytes: new Uint8Array(pieces.map(([, bytes]) => bytes[0]!)) });
    }));

  it('gives what Drive said, read in pieces, as it would if it came at once', async () => {
    const said = new TextEncoder().encode(JSON.stringify(CELLS));
    const found = await about('file-1', 'token', inPieces([[0, said.slice(0, 20)], [0, said.slice(20)]], 'ends'));
    expect(found).toMatchObject({ kind: 'file', file: { id: 'file-1', name: 'Cells.op', revision: 'rev-1' } });
  });
});

describe('what tells exactly what is in a file', () => {
  it('is the SHA-256 of its bytes, as Drive gives it for a file', async () => {
    expect(await contentHash(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const drive = driveSaying(answer(200, { ...CELLS, sha256Checksum: 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD' }));
    expect(await about('file-1', 'token', drive.fetch)).toMatchObject({ file: { sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' } });
  });
});
