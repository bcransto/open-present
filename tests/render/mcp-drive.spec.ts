import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { expect, test } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import type { LessonDescription } from '../../src/headless/steps';
import { ChangeLog } from '../../mcp/change-log.ts';
import { command } from '../../mcp/command.ts';
import { DriveStore } from '../../mcp/drive-store.ts';
import { GoogleAccess, writeSignIn } from '../../mcp/google.ts';
import { startServer } from '../../mcp/server.ts';
import { FakeGoogle } from '../helpers/fake-google.ts';
import { fixtures } from './helpers/pictures';

/**
 * The MCP server keeping its lessons in a folder in Google Drive, asked by
 * a real MCP client as Claude would ask it, against a Google of the tests'
 * own that answers as Drive does. Nothing here reaches the real Google.
 */

test.describe.configure({ mode: 'serial' });

const allObjects = readFileSync(fixtures.find((each) => each.name === 'all-objects')!.path);
const FAULT = 'The server went wrong';

interface Result {
  content: Array<{ type: string; text?: string; data?: string }>;
  isError?: boolean;
}

let google: FakeGoogle;
let place: string;
let signInFile: string;
let lessons: string;
let energy: string;
let secret: string;
let faults: string[];
/** Every reply a tool gave, as the client had it. */
const replies: string[] = [];
let server: Awaited<ReturnType<typeof startServer>>;
let client: Client;

test.beforeAll(async () => {
  google = await FakeGoogle.start();
  place = mkdtempSync(join(tmpdir(), 'op-mcp-drive-'));
  signInFile = join(place, 'sign-in.json');
  await writeSignIn(signInFile, { clientId: google.clientId, clientSecret: google.clientSecret, refreshToken: google.signedIn() });
  lessons = google.folder('openPresent');
  energy = google.file('Energy Transfer.op', allObjects, { parent: lessons });
  secret = google.file('Secret.op', allObjects, { parent: google.folder('Elsewhere') });
  faults = [];
  const store = DriveStore.on({ folder: lessons, access: new GoogleAccess(signInFile, google.endpoints, 20), drive: google.endpoints.drive, seconds: 10, maxBytes: 32 * 1024 * 1024 });
  await store.checkFolder();
  server = await startServer({
    port: 0,
    store,
    changes: await ChangeLog.open(join(place, 'changes.log')),
    limits: { requestBytes: 256 * 1024, listItems: 10_000, steps: 50, pages: 3, waiting: 20, megapixels: 16, callSeconds: 60, connections: 50, sendingSeconds: 30, lessonBytes: 32 * 1024 * 1024 },
    logFault: (line) => faults.push(line),
  });
  client = new Client({ name: 'openpresent-tests', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(server.url)));
});

test.afterAll(async () => {
  await client.close();
  await server.close();
  await google.close();
  rmSync(place, { recursive: true, force: true });
});

const call = async (name: string, args: Record<string, unknown> = {}): Promise<Result> => {
  const result = (await client.callTool({ name, arguments: args })) as Result;
  replies.push(JSON.stringify(result));
  return result;
};
const textOf = (result: Result): string =>
  result.content
    .filter((each) => each.type === 'text')
    .map((each) => each.text)
    .join('\n');
const valueOf = <T>(result: Result): T => {
  expect(result.isError, textOf(result)).toBeFalsy();
  return JSON.parse(result.content.find((each) => each.type === 'text')!.text!) as T;
};
function expectRefused(result: Result, says: string): void {
  expect(result.isError, `not refused: ${textOf(result)}`).toBe(true);
  expect(textOf(result)).toContain(says);
  expect(textOf(result)).not.toContain(FAULT);
}
const revisionOf = async (lesson: string): Promise<string> => valueOf<{ revision: string }>(await call('describe_lesson', { lesson })).revision;
const heldBy = (fileId: string) => readLessonFile(google.files.get(fileId)!.revisions.at(-1)!.bytes).lesson;
const changesLogged = (): Array<Record<string, unknown>> =>
  readFileSync(join(place, 'changes.log'), 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);

test('lists, describes, draws, changes and creates the lessons in the folder in Drive, and logs each change with where it went', async () => {
  expect(valueOf<{ lessons: unknown[] }>(await call('list_lessons')).lessons).toEqual([{ id: energy, name: 'Energy Transfer.op' }]);
  const described = valueOf<{ lesson: LessonDescription; revision: string }>(await call('describe_lesson', { lesson: energy }));
  expect(described.lesson.title).toBe('All Objects');
  expect(described.revision).toMatch(/^[0-9a-f]{32}$/);
  const drawn = await call('draw_pages', { lesson: energy, pages: [1] });
  expect(drawn.content.filter((each) => each.type === 'image')).toHaveLength(1);

  const steps = [{ do: 'addText', page: 1, at: [72, 400], words: 'Added in Drive' }];
  const changed = valueOf<{ revision: string }>(await call('change_lesson', { lesson: energy, revision: described.revision, steps }));
  expect(changed.revision).not.toBe(described.revision);
  expect(changed.revision).toBe(await revisionOf(energy));
  expect(heldBy(energy).pages[0]!.objects.some((object) => (object as TextObject).text === 'Added in Drive')).toBe(true);

  const made = valueOf<{ id: string; name: string; revision: string }>(await call('create_lesson', { name: 'Momentum.op', steps: [{ do: 'addText', at: [72, 60], words: 'Momentum' }] }));
  expect(google.files.get(made.id)!.parents).toEqual([lessons]);
  expect(heldBy(made.id).title).toBe('Momentum');
  expect(made.revision).toBe(await revisionOf(made.id));
  expectRefused(await call('create_lesson', { name: 'Momentum.op', steps: [] }), 'There is a lesson called Momentum.op already.');

  expect(changesLogged().map(({ tool, store, lesson, name }) => ({ tool, store, lesson, name }))).toEqual([
    { tool: 'change_lesson', store: `the Google Drive folder ${lessons}`, lesson: energy, name: 'Energy Transfer.op' },
    { tool: 'create_lesson', store: `the Google Drive folder ${lessons}`, lesson: made.id, name: 'Momentum.op' },
  ]);
});

test('downloads a lesson once for the calls that follow one another on it, and again once it has changed, with the same answers', async () => {
  const describe = async (): Promise<string> => textOf(await call('describe_lesson', { lesson: energy }));
  const held = google.files.get(energy)!.revisions.at(-1)!.bytes;
  const first = await describe();
  const downloads = google.count('media');
  await call('draw_pages', { lesson: energy, pages: [1] });
  const tried = valueOf<{ revision: string }>(await call('try_steps', { lesson: energy, steps: [{ do: 'addBlankPage' }] }));
  // The same answer as when it was downloaded, and Drive was not asked for its bytes again.
  expect(await describe()).toBe(first);
  expect(google.count('media')).toBe(downloads);

  // Changed by the server, and then in the app: each is downloaded, once, and described as it is then.
  await call('change_lesson', { lesson: energy, revision: tried.revision, steps: [{ do: 'addBlankPage' }] });
  const changed = await describe();
  expect(changed).not.toBe(first);
  expect(await describe()).toBe(changed);
  // The app puts back what it held, which the tests after this one go on from: no longer what was read last, it is downloaded.
  google.saveElsewhere(energy, held);
  expect(await describe()).toBe(first);
  expect(google.count('media')).toBe(downloads + 2);
});

test('saves a change only to the revision it was told, so that one changed in Drive since, or sent again, is refused', async () => {
  const revision = await revisionOf(energy);
  google.saveElsewhere(energy, google.files.get(secret)!.revisions[0]!.bytes);
  const inTheApp = google.files.get(energy)!.revisions.length;
  expectRefused(await call('change_lesson', { lesson: energy, revision, steps: [{ do: 'addBlankPage' }] }), 'Energy Transfer.op is not that revision, so nothing was saved.');
  expect(google.files.get(energy)!.revisions).toHaveLength(inTheApp);

  const now = await revisionOf(energy);
  const pages = heldBy(energy).pages.length;
  valueOf(await call('change_lesson', { lesson: energy, revision: now, steps: [{ do: 'addBlankPage' }] }));
  expectRefused(await call('change_lesson', { lesson: energy, revision: now, steps: [{ do: 'addBlankPage' }] }), 'is not that revision');
  expect(heldBy(energy).pages).toHaveLength(pages + 1);
});

test('gives back no revision a change can be made from without describing the lesson again, when another save comes just after one', async () => {
  const revision = await revisionOf(energy);
  google.misbehave('upload', { lose: true }, { before: () => google.saveElsewhere(energy, google.files.get(secret)!.revisions[0]!.bytes) });
  const changed = await call('change_lesson', { lesson: energy, revision, steps: [{ do: 'addText', page: 1, at: [72, 300], words: 'Saved over' }] });
  const reply = valueOf<{ revision: string; lesson: LessonDescription }>(changed);
  expect(textOf(changed)).toContain('This change was saved, and another save of Energy Transfer.op came in Drive just after it');
  // What the reply describes and the revision it gives are of one lesson: the one sent, which Drive no longer holds.
  expect(reply.revision).not.toBe(await revisionOf(energy));
  expectRefused(await call('change_lesson', { lesson: energy, revision: reply.revision, steps: [{ do: 'addBlankPage' }] }), 'Energy Transfer.op is not that revision, so nothing was saved.');
});

test('reaches no file outside its folder in Drive, whatever id it is given', async () => {
  const before = google.files.get(secret)!.revisions.length;
  for (const lesson of [secret, lessons, `${energy}/../${secret}`, "' or '1' = '1"]) {
    expectRefused(await call('describe_lesson', { lesson }), 'There is no lesson');
    expectRefused(await call('change_lesson', { lesson, revision: 'x', steps: [{ do: 'addBlankPage' }] }), 'There is no lesson');
  }
  expect(google.files.get(secret)!.revisions).toHaveLength(before);
});

test('saves once a change whose answer from Drive is lost, and says it was saved', async () => {
  const revision = await revisionOf(energy);
  const before = google.files.get(energy)!.revisions.length;
  google.misbehave('upload', { lose: true });
  const changed = valueOf<{ revision: string }>(await call('change_lesson', { lesson: energy, revision, steps: [{ do: 'addBlankPage' }] }));
  expect(google.files.get(energy)!.revisions).toHaveLength(before + 1);
  expect(changed.revision).toBe(await revisionOf(energy));
});

test('says in plain words when Drive is out of reach, with what more is known logged, and answers once it is back', async () => {
  google.misbehave('list', ...Array.from({ length: 30 }, () => ({ status: 503 })));
  const result = await call('list_lessons');
  expectRefused(result, 'Google Drive could not be reached, or was too busy to answer, so the server could not list the lessons. Ask again in a while. What is known of it is logged as ');
  expect(textOf(result)).not.toContain('503');
  const reference = /logged as ([0-9a-f]{8})/.exec(textOf(result))![1]!;
  expect(faults.find((line) => line.includes(reference))).toContain('503 backendError');
  google.behave('list');
  expect(valueOf<{ lessons: unknown[] }>(await call('list_lessons')).lessons.length).toBeGreaterThan(0);
});

test('says every call needs the server signing in again once its sign-in is turned down, keeps running, and answers once it is signed in again', async () => {
  google.refreshTokens.clear();
  google.expireAccessTokens();
  for (const [name, args] of [
    ['list_lessons', {}],
    ['describe_lesson', { lesson: energy }],
    ['create_lesson', { name: 'Waves.op', steps: [] }],
  ] as const) {
    const result = await call(name, args);
    expectRefused(result, "The server's sign-in to Google Drive was turned down");
    expect(textOf(result)).toContain('npm run mcp -- sign-in');
  }
  expect(google.named('Waves.op', lessons)).toEqual([]);
  await writeSignIn(signInFile, { clientId: google.clientId, clientSecret: google.clientSecret, refreshToken: google.signedIn() });
  expect(valueOf<{ lessons: unknown[] }>(await call('list_lessons')).lessons.length).toBeGreaterThan(0);
});

test('never logs, keeps in the change log or gives back the client secret or a token, whatever went wrong', async () => {
  // A save whose answer is lost with the sign-in turned down, and a download sent elsewhere, both logged as faults.
  const revision = await revisionOf(energy);
  google.misbehave('upload', { lose: true }, { before: () => (google.refreshTokens.clear(), google.expireAccessTokens()) });
  expect((await call('change_lesson', { lesson: energy, revision, steps: [{ do: 'addBlankPage' }] })).isError).toBe(true);
  await writeSignIn(signInFile, { clientId: google.clientId, clientSecret: google.clientSecret, refreshToken: google.signedIn() });
  google.misbehave('media', { redirect: `https://download.example.test/?access_token=${google.issued.at(-1)}` });
  expect((await call('describe_lesson', { lesson: energy })).isError).toBe(true);
  expect(faults.length).toBeGreaterThan(1);
  expect(google.secrets().length).toBeGreaterThan(3);
  expect(google.secretsIn(faults.join('\n'))).toEqual([]);
  expect(google.secretsIn(readFileSync(join(place, 'changes.log'), 'utf8'))).toEqual([]);
  expect(google.secretsIn(replies.join('\n'))).toEqual([]);
});

test('starts on a folder whose id begins with a dash, given after --drive-folder as any id is', async () => {
  const dashed = google.folder('Dashed', { id: '-Dashed_folder-1' });
  const printed: string[] = [];
  const io = { endpoints: google.endpoints, out: (line: string) => printed.push(line), err: (line: string) => printed.push(line), openBrowser: () => {}, firstWait: 20 };
  const running = (await command(['--drive-folder', dashed, '--sign-in', signInFile, '--changes', join(place, 'dashed-changes.log'), '--port', '0'], io))!;
  await running.stop();
  expect(printed.join('\n')).not.toContain('ambiguous');
  expect(printed.some((line) => line.includes('"Dashed"'))).toBe(true);
  expect(printed.filter((line) => line === 'Stopped.')).toHaveLength(1);
});

test('prints none of the client secret or a token, as it starts with Drive out of reach and as it stops', async () => {
  const printed: string[] = [];
  const io = { endpoints: google.endpoints, out: (line: string) => printed.push(line), err: (line: string) => printed.push(line), openBrowser: () => {}, firstWait: 20 };
  const started = [`--drive-folder`, lessons, '--sign-in', signInFile, '--changes', join(place, 'changes.log'), '--port', '0'];
  // Started as it should be, and with Drive turning the server down, which it prints with all that is known of it.
  for (const before of [() => {}, () => google.misbehave('about', ...Array.from({ length: 30 }, () => ({ status: 503 })))]) {
    before();
    const running = (await command(started, io))!;
    await running.stop();
    google.behave('about');
  }
  expect(printed.some((line) => line.includes('The folder in Google Drive could not be looked at yet') && line.includes('503'))).toBe(true);
  expect(printed.filter((line) => line === 'Stopped.')).toHaveLength(2);
  expect(google.secretsIn(printed.join('\n'))).toEqual([]);
});
