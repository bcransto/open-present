import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { ChangeLog } from '../../../mcp/change-log.ts';
import { DriveStore } from '../../../mcp/drive-store.ts';
import { GoogleAccess, writeSignIn } from '../../../mcp/google.ts';
import { settle, wordsOf } from '../../../mcp/outcome.ts';
import type { NotKnownWhy, Outcome, Saving, Told } from '../../../mcp/outcome.ts';
import { FakeGoogle } from '../../helpers/fake-google.ts';
import type { Misdeed } from '../../helpers/fake-google.ts';
import { bytes, text } from './store-contract.ts';

/**
 * Every way a save, or the making of a lesson, in Google Drive can come
 * out that the store can meet, one row each: how Drive answered the sending,
 * what the look at the lesson afterwards found, and what Drive's list of its
 * versions said. For each, what the tests' Google holds at the end is the
 * truth, and what the caller is told, the revision it is given and the
 * change log's line must agree with it; and the caller sending the same
 * again must never make the change twice.
 *
 * Rows that cannot happen, and why:
 * - A change whose answer gave its MD5 and version is not looked at again:
 *   the answer says what was saved. So "saved with its MD5" has no look.
 * - Drive saying a change was saved, and the look finding other bytes, needs
 *   no versions: it was saved, and saved over since.
 * - A new lesson has one version: its versions are never asked.
 *
 * No row is a fault: once anything has been sent, what was sent may be saved,
 * so the store gives back what came of it and the change log has its line.
 * Only before then, as for a lesson not of the revision read, is a call
 * refused, and that is not here.
 */

/** How Drive answered the sending. */
type Upload =
  | 'saved with its MD5'
  | 'saved with an MD5 not what was sent'
  | 'saved, without its MD5'
  | 'saved, without its id'
  | 'lost, then asked: saved'
  | 'lost, then asked: saved, the answer bare'
  | 'lost, then 404: nothing saved'
  | 'lost, then 404: saved'
  | 'lost, then signed out: nothing saved'
  | 'lost, then signed out: saved'
  | 'lost, then no answer in time: saved'
  | 'lost, then Drive is full: nothing saved'
  | 'lost, then forbidden: saved'
  | 'lost, then 400: nothing saved'
  | 'the answer cut part way: saved'
  | 'no answer in time: nothing saved'
  | 'refused at once: Drive is full'
  | 'refused at once: forbidden'
  | 'refused at once: 400'
  | 'refused at once: signed out';

/** What the look at the lesson afterwards found. */
type Look = 'not made' | 'what was sent' | 'what it held before' | 'another save' | 'another save of what it held before' | '503 till the end' | 'signed out' | 'no answer in time' | 'no such file' | 'in the bin' | 'moved out of the folder';

/** What Drive's list of the lesson's versions said. */
type Versions = 'not asked' | 'as they are' | 'another save just before' | 'another save just after' | 'without the version read' | 'without the one sent' | 'unreadable' | 'signed out' | 'no such file';

/** What Drive holds at the end, as the tests' Google says. */
type Holds = 'what was sent' | 'what it held before' | 'another save' | 'no such file' | 'nothing of the name' | 'one lesson of the name' | 'two lessons of the name';

interface Row {
  upload: Upload;
  look: Look;
  versions: Versions;
  /** Drive makes a new file under an id of its own, whatever it was asked: it does not say that it keeps to the one asked. */
  idIgnored?: boolean;
  /** Another lesson of the name is made just before the server looks for one after making its own. */
  twin?: boolean;
  holds: Holds;
  /** Whether the call changed the lesson, or made it, as Drive holds. */
  truth: boolean;
  /** What the caller is told. */
  told: Outcome['changed'];
  /** What more the caller is told, in order. */
  /** A telling part of the words the caller is given, or none for a plain yes, which says nothing more. */
  says: string;
  /** What more the caller is told, and why it is not known, as `because ...`. */
  notes: Array<Exclude<Told['of'], 'notKnown'> | `because ${NotKnownWhy}`>;
}

const SENT = 'from Claude';
const BEFORE = 'energy';
const OTHER = 'changed in the app';
const md5 = (words: string): string => createHash('md5').update(bytes(words)).digest('hex');

const changing: Row[] = [
  { upload: 'saved with its MD5', look: 'not made', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'another save just before', holds: 'what was sent', truth: true, told: 'yes', notes: ['cameBefore'], says: 'just before it, and this one was saved over it' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'another save just after', holds: 'another save', truth: true, told: 'yes', notes: ['savedOver'], says: 'came in Drive just after' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'without the version read', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut'], says: 'could not be found out whether another save' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'unreadable', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut'], says: 'could not be found out whether another save' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'without the one sent', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut'], says: 'could not be found out whether another save' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'signed out', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut', 'signIn'], says: 'could not be found out whether another save' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'no such file', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut'], says: 'could not be found out whether another save' },
  { upload: 'the answer cut part way: saved', look: 'what was sent', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved with an MD5 not what was sent', look: 'not made', versions: 'not asked', holds: 'what was sent', truth: true, told: 'not known', notes: ['answerWrong'], says: 'says other than was sent was' },
  { upload: 'saved, without its MD5', look: 'what was sent', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved, without its MD5', look: 'another save', versions: 'not asked', holds: 'another save', truth: true, told: 'yes', notes: ['savedOver'], says: 'came in Drive just after' },
  { upload: 'saved, without its MD5', look: '503 till the end', versions: 'not asked', holds: 'what was sent', truth: true, told: 'yes', notes: ['notLookedAt'], says: 'could not be looked at' },
  { upload: 'saved, without its MD5', look: 'signed out', versions: 'not asked', holds: 'what was sent', truth: true, told: 'yes', notes: ['notLookedAt', 'signIn'], says: 'could not be looked at' },
  { upload: 'saved, without its MD5', look: 'no answer in time', versions: 'not asked', holds: 'what was sent', truth: true, told: 'yes', notes: ['notLookedAt'], says: 'could not be looked at' },
  { upload: 'saved, without its MD5', look: 'no such file', versions: 'not asked', holds: 'no such file', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'saved, without its MD5', look: 'in the bin', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'saved, without its MD5', look: 'moved out of the folder', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'lost, then asked: saved', look: 'not made', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then asked: saved, the answer bare', look: 'what was sent', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then asked: saved, the answer bare', look: 'another save', versions: 'not asked', holds: 'another save', truth: true, told: 'yes', notes: ['savedOver'], says: 'came in Drive just after' },

  { upload: 'lost, then 404: nothing saved', look: 'what it held before', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: [], says: 'so the change was not saved. Ask again.' },
  // Another save since, and none of what was sent among the versions: Drive need not keep one of a save another came straight after.
  { upload: 'lost, then 404: nothing saved', look: 'another save', versions: 'as they are', holds: 'another save', truth: false, told: 'not known', notes: ['because not listed'], says: 'does not say whether this change was among them' },
  { upload: 'lost, then 404: nothing saved', look: 'no answer in time', versions: 'not asked', holds: 'what it held before', truth: false, told: 'not known', notes: ['because not looked at'], says: 'could not be looked at in time' },
  { upload: 'lost, then 404: saved', look: 'what was sent', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then 404: saved', look: 'what was sent', versions: 'without the version read', holds: 'what was sent', truth: true, told: 'yes', notes: ['notFoundOut'], says: 'could not be found out whether another save' },
  { upload: 'lost, then 404: saved', look: 'another save', versions: 'as they are', holds: 'another save', truth: true, told: 'yes', notes: ['savedOver'], says: 'came in Drive just after' },
  { upload: 'lost, then 404: saved', look: 'another save of what it held before', versions: 'as they are', holds: 'what it held before', truth: true, told: 'yes', notes: ['savedOver'], says: 'came in Drive just after' },
  { upload: 'lost, then 404: saved', look: 'another save', versions: 'without the version read', holds: 'another save', truth: true, told: 'not known', notes: ['because not listed'], says: 'does not say whether this change was among them' },
  { upload: 'lost, then 404: saved', look: 'another save', versions: 'without the one sent', holds: 'another save', truth: true, told: 'not known', notes: ['because not listed'], says: 'does not say whether this change was among them' },
  { upload: 'lost, then 404: saved', look: '503 till the end', versions: 'not asked', holds: 'what was sent', truth: true, told: 'not known', notes: ['because not looked at'], says: 'could not be looked at in time' },
  { upload: 'lost, then 404: saved', look: 'signed out', versions: 'not asked', holds: 'what was sent', truth: true, told: 'not known', notes: ['because not looked at', 'signIn'], says: 'the sign-in was turned down part way' },
  { upload: 'lost, then 404: saved', look: 'no such file', versions: 'not asked', holds: 'no such file', truth: true, told: 'not known', notes: ['because gone'], says: 'is no longer among the lessons' },
  { upload: 'lost, then 404: saved', look: 'in the bin', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'lost, then 404: saved', look: 'another save', versions: 'unreadable', holds: 'another save', truth: true, told: 'not known', notes: ['because versions unread'], says: 'its versions in Drive could not be read' },
  { upload: 'lost, then no answer in time: saved', look: 'not made', versions: 'not asked', holds: 'what was sent', truth: true, told: 'not known', notes: ['because no answer'], says: 'could not be asked in time' },
  { upload: 'lost, then Drive is full: nothing saved', look: 'what it held before', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['full'], says: 'The Google Drive the lessons are in is full, so' },
  { upload: 'lost, then forbidden: saved', look: 'what was sent', versions: 'as they are', holds: 'what was sent', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then 400: nothing saved', look: 'what it held before', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['refused'], says: 'Google Drive would not let the server' },
  { upload: 'lost, then signed out: nothing saved', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'not known', notes: ['signIn'], says: 'the sign-in was turned down part way' },
  { upload: 'lost, then signed out: saved', look: 'not made', versions: 'not asked', holds: 'what was sent', truth: true, told: 'not known', notes: ['signIn'], says: 'the sign-in was turned down part way' },
  { upload: 'no answer in time: nothing saved', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'not known', notes: ['because no answer'], says: 'could not be asked in time' },
  { upload: 'refused at once: Drive is full', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['full'], says: 'The Google Drive the lessons are in is full, so' },
  { upload: 'refused at once: forbidden', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['refused'], says: 'Google Drive would not let the server' },
  { upload: 'refused at once: 400', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['refused'], says: 'Google Drive would not let the server' },
  { upload: 'refused at once: signed out', look: 'not made', versions: 'not asked', holds: 'what it held before', truth: false, told: 'no', notes: ['signIn'], says: 'So the change was not saved' },
];

const making: Row[] = [
  { upload: 'saved with its MD5', look: 'not made', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'not asked', idIgnored: true, holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved with its MD5', look: 'not made', versions: 'not asked', twin: true, holds: 'two lessons of the name', truth: true, told: 'yes', notes: ['twin'], says: 'Another lesson called Momentum.op was made in the folder at the same moment' },
  { upload: 'saved with an MD5 not what was sent', look: 'not made', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'not known', notes: ['answerWrong'], says: 'says other than was sent was' },
  { upload: 'saved, without its id', look: 'what was sent', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved, without its id', look: 'no such file', versions: 'not asked', idIgnored: true, holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['noId'], says: 'Google Drive did not say its id' },
  { upload: 'saved, without its id', look: 'another save', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['savedOver'], says: 'Momentum.op was made, and another save of it came in Drive just after' },
  { upload: 'saved, without its id', look: 'what was sent', versions: 'not asked', twin: true, holds: 'two lessons of the name', truth: true, told: 'yes', notes: ['twin'], says: 'Another lesson called Momentum.op was made in the folder at the same moment' },
  { upload: 'saved, without its MD5', look: 'moved out of the folder', versions: 'not asked', holds: 'nothing of the name', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'the answer cut part way: saved', look: 'what was sent', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then no answer in time: saved', look: 'not made', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'not known', notes: ['because no answer'], says: 'could not be asked in time' },
  { upload: 'lost, then Drive is full: nothing saved', look: 'no such file', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'not known', notes: ['because not under its id'], says: 'there is no file of the id it was sent with' },
  { upload: 'lost, then forbidden: saved', look: 'what was sent', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved, without its MD5', look: 'what was sent', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'saved, without its MD5', look: 'another save', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['savedOver'], says: 'Momentum.op was made, and another save of it came in Drive just after' },
  { upload: 'saved, without its MD5', look: '503 till the end', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['notLookedAt'], says: 'Momentum.op was made, but what Drive held once it was could not be looked at' },
  { upload: 'saved, without its MD5', look: 'signed out', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['notLookedAt', 'signIn', 'twinNotFoundOut', 'signIn'], says: 'Momentum.op was made, but what Drive held once it was could not be looked at' },
  { upload: 'saved, without its MD5', look: 'no answer in time', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['notLookedAt', 'twinNotFoundOut'], says: 'Momentum.op was made, but what Drive held once it was could not be looked at' },
  { upload: 'saved, without its MD5', look: 'no such file', versions: 'not asked', holds: 'nothing of the name', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'saved, without its MD5', look: 'in the bin', versions: 'not asked', holds: 'nothing of the name', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'lost, then asked: saved', look: 'not made', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then 404: nothing saved', look: 'no such file', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'not known', notes: ['because not under its id'], says: 'there is no file of the id it was sent with' },
  { upload: 'lost, then 404: saved', look: 'what was sent', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: [], says: '' },
  { upload: 'lost, then 404: saved', look: 'another save', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'yes', notes: ['savedOver'], says: 'Momentum.op was made, and another save of it came in Drive just after' },
  { upload: 'lost, then 404: saved', look: 'moved out of the folder', versions: 'not asked', holds: 'nothing of the name', truth: true, told: 'yes', notes: ['leftFolder'], says: 'has been put in the trash, or moved out of the folder' },
  { upload: 'lost, then 404: saved', look: 'no such file', versions: 'not asked', idIgnored: true, holds: 'one lesson of the name', truth: true, told: 'not known', notes: ['because not under its id'], says: 'there is no file of the id it was sent with' },
  { upload: 'lost, then 404: saved', look: '503 till the end', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'not known', notes: ['because not looked at'], says: 'could not be looked at in time' },
  { upload: 'lost, then 404: saved', look: 'signed out', versions: 'not asked', holds: 'one lesson of the name', truth: true, told: 'not known', notes: ['because not looked at', 'signIn'], says: 'the sign-in was turned down part way' },
  { upload: 'lost, then signed out: nothing saved', look: 'not made', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'not known', notes: ['signIn'], says: 'the sign-in was turned down part way' },
  { upload: 'no answer in time: nothing saved', look: 'not made', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'not known', notes: ['because no answer'], says: 'could not be asked in time' },
  { upload: 'refused at once: Drive is full', look: 'not made', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'no', notes: ['full'], says: 'The Google Drive the lessons are in is full, so' },
  { upload: 'refused at once: forbidden', look: 'not made', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'no', notes: ['refused'], says: 'Google Drive would not let the server' },
  { upload: 'refused at once: signed out', look: 'not made', versions: 'not asked', holds: 'nothing of the name', truth: false, told: 'no', notes: ['signIn'], says: 'So Momentum.op was not made' },
];

const name = (row: Row): string =>
  [`sent: ${row.upload}`, row.look === 'not made' ? null : `looked at: ${row.look}`, row.versions === 'not asked' ? null : `versions: ${row.versions}`, row.idIgnored ? 'its id not kept' : null, row.twin ? 'another of the name made' : null]
    .filter((each) => each !== null)
    .join('; ') + ` => ${row.told}${row.notes.length > 0 ? ` (${row.notes.join(', ')})` : ''}`;

/** The rows that wait for the store's time to run out are given a short one. */
const waitsOut = (row: Row): boolean => row.upload.includes('no answer in time') || row.look === 'no answer in time';

let ended: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const end of ended) await end();
  ended = [];
});

async function setUp(row: Row) {
  const google = await FakeGoogle.start();
  const place = mkdtempSync(join(tmpdir(), 'op-outcomes-'));
  ended.push(async () => {
    await google.close();
    rmSync(place, { recursive: true, force: true });
  });
  const signInFile = join(place, 'sign-in.json');
  const signIn = () => writeSignIn(signInFile, { clientId: google.clientId, clientSecret: google.clientSecret, refreshToken: google.signedIn() });
  await signIn();
  const lessons = google.folder('openPresent');
  const energy = google.file('Energy.op', bytes(BEFORE), { parent: lessons });
  const store = DriveStore.on({ folder: lessons, access: new GoogleAccess(signInFile, google.endpoints, 20), drive: google.endpoints.drive, seconds: waitsOut(row) ? 1 : 10, maxBytes: 1024 * 1024 });
  const changes = await ChangeLog.open(join(place, 'changes.log'));
  const logged = (): Array<Record<string, unknown>> =>
    readFileSync(join(place, 'changes.log'), 'utf8')
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { google, lessons, energy, store, changes, logged, signIn, signInFile };
}

type Place = Awaited<ReturnType<typeof setUp>>;
const signOut = (google: FakeGoogle) => (): void => {
  google.refreshTokens.clear();
  google.expireAccessTokens();
};

/** Has Drive answer as the row says: `looks` is how many looks at a file come before the one after the sending, and `target` the file sent. */
function misbehave(place: Place, row: Row, looks: number, target: () => string | undefined): void {
  const { google } = place;
  const upload: Misdeed[] = [];
  if (row.versions === 'another save just before') upload.push({ before: () => google.saveElsewhere(place.energy, bytes(OTHER)) });
  switch (row.upload) {
    case 'saved with an MD5 not what was sent':
      google.uploadAnswerMd5 = 'f'.repeat(32);
      break;
    case 'saved, without its MD5':
      google.uploadAnswerFields = ['id', 'name', 'parents'];
      break;
    case 'saved, without its id':
      google.uploadAnswerFields = ['name', 'parents', 'md5Checksum', 'headRevisionId'];
      break;
    case 'lost, then asked: saved':
      upload.push({ lose: true });
      break;
    case 'lost, then asked: saved, the answer bare':
      upload.push({ lose: true });
      google.statusAnswerFields = ['kind'];
      break;
    case 'lost, then 404: nothing saved':
      upload.push({ drop: true }, { status: 404, reason: 'notFound' });
      break;
    case 'lost, then 404: saved':
      upload.push({ lose: true }, { status: 404, reason: 'notFound' });
      break;
    case 'lost, then signed out: nothing saved':
      upload.push({ drop: true }, { before: signOut(google) });
      break;
    case 'lost, then signed out: saved':
      upload.push({ lose: true }, { before: signOut(google) });
      break;
    case 'no answer in time: nothing saved':
      upload.push(...Array.from({ length: 10 }, () => ({ hang: true as const })));
      break;
    case 'lost, then no answer in time: saved':
      upload.push({ lose: true }, ...Array.from({ length: 10 }, () => ({ hang: true as const })));
      break;
    case 'lost, then Drive is full: nothing saved':
      upload.push({ drop: true }, { status: 403, reason: 'storageQuotaExceeded' });
      break;
    case 'lost, then forbidden: saved':
      upload.push({ lose: true }, { status: 403, reason: 'forbidden' });
      break;
    case 'lost, then 400: nothing saved':
      upload.push({ drop: true }, { status: 400, reason: 'badRequest' });
      break;
    case 'the answer cut part way: saved':
      upload.push({ cut: true });
      break;
    case 'refused at once: Drive is full':
      upload.push({ status: 403, reason: 'storageQuotaExceeded' });
      break;
    case 'refused at once: forbidden':
      upload.push({ status: 403, reason: 'forbidden' });
      break;
    case 'refused at once: 400':
      upload.push({ status: 400, reason: 'badRequest' });
      break;
    case 'refused at once: signed out':
      upload.push({ status: 401, reason: 'authError' }, { status: 401, reason: 'authError' });
      break;
  }
  google.misbehave('upload', ...upload);
  const first: Misdeed[] = Array.from({ length: looks }, () => ({ slow: 0 }));
  const look: Misdeed[] = {
    'not made': [],
    'what was sent': [],
    'what it held before': [],
    'another save': [{ before: () => google.saveElsewhere(target()!, bytes(OTHER)) }],
    // The bytes it held before, saved again, under a version of their own.
    'another save of what it held before': [{ before: () => google.saveElsewhere(target()!, bytes(BEFORE)) }],
    '503 till the end': Array.from({ length: 30 }, () => ({ status: 503 })),
    'signed out': [{ before: signOut(google) }],
    'no answer in time': Array.from({ length: 10 }, () => ({ hang: true as const })),
    // None there at all, or none of the id asked for, is no such file as it is; one there is taken away.
    'no such file': row.idIgnored || !row.truth ? [] : [{ before: () => google.files.delete(target()!) }],
    'in the bin': [{ before: () => (google.files.get(target()!)!.trashed = true) }],
    'moved out of the folder': [{ before: () => (google.files.get(target()!)!.parents = [google.folder('Elsewhere')]) }],
  }[row.look];
  if (look.length > 0) google.misbehave('about', ...first, ...look);
  if (row.versions === 'without the version read') google.revisionsLeftOut.add(google.files.get(place.energy)!.revisions.at(-1)!.id);
  if (row.versions === 'unreadable') google.misbehave('revisions', { status: 403, reason: 'insufficientPermissions' });
  // Drive may keep no version of a save another came straight after: it is left out of the list.
  const sentVersions = () => {
    for (const version of google.files.get(place.energy)?.revisions ?? []) if (text(version.bytes) === SENT) google.revisionsLeftOut.add(version.id);
  };
  if (row.versions === 'signed out') google.misbehave('revisions', { before: signOut(google) });
  if (row.versions === 'no such file') google.misbehave('revisions', { status: 404, reason: 'notFound' });
  if (row.versions === 'without the one sent') google.misbehave('revisions', { before: sentVersions });
  if (row.versions === 'another save just after') google.misbehave('revisions', { before: () => google.saveElsewhere(place.energy, bytes(OTHER)) });
  if (row.idIgnored) google.ignoreChosenIds = true;
  // The lists of lessons in the folder before the sending, and the one after it, just before which the other lesson of the name is made.
  if (row.twin) google.misbehave('list', { slow: 0 }, { slow: 0 }, { before: () => google.file('Momentum.op', bytes('another'), { parent: place.lessons }) });
}

/** Drive as it would be again: answering as it should, with the server signed in. */
async function behave(place: Place): Promise<void> {
  const { google } = place;
  for (const route of ['upload', 'about', 'revisions', 'list'] as const) google.behave(route);
  google.uploadAnswerFields = null;
  google.statusAnswerFields = null;
  google.uploadAnswerMd5 = null;
  google.revisionsLeftOut.clear();
  await place.signIn();
}

/** What came of a call, as the tools take it: the outcome, logged as it says, or the fault. */
async function settled(place: Place, saving: Saving, call: () => Promise<Outcome>) {
  let outcome: Outcome;
  try {
    outcome = await call();
  } catch (error) {
    return { fault: error };
  }
  const record = (saved: 'not known' | null) => place.changes.record({ tool: saving, store: place.store.where, lesson: outcome.id, name: outcome.name, steps: [], ...(saved ? { saved } : {}) });
  const told = await settle(saving, outcome, record).then(
    ({ saved }) => saved,
    (error: unknown) => error as Error,
  );
  return { outcome, told };
}

function expectAgreeing(row: Row, saving: Saving, got: Awaited<ReturnType<typeof settled>>, logged: Array<Record<string, unknown>>): void {
  expect('outcome' in got, `no fault: ${'fault' in got ? String(got.fault) : ''}`).toBe(true);
  const { outcome, told } = got as Extract<typeof got, { outcome: Outcome }>;
  expect(outcome.changed).toBe(row.told);
  // The words, which say as the outcome does.
  const words = wordsOf(saving, outcome);
  if (row.says === '') expect(words).toBe('');
  else expect(words).toContain(row.says);
  expect(outcome.told.map((each) => (each.of === 'notKnown' ? `because ${each.why}` : each.of))).toEqual(row.notes);
  // Told that it was, or was not, changed, only when it was, or was not.
  if (row.told === 'yes') expect(row.truth).toBe(true);
  if (row.told === 'no') expect(row.truth).toBe(false);
  // The revision given is that of what was sent, whenever it was saved, and none when that is not so or not known.
  expect(outcome.revision).toBe(row.told === 'yes' ? md5(saving === 'change_lesson' ? SENT : 'momentum') : null);
  if (row.told === 'yes') expect(told).not.toBeInstanceOf(Error);
  else expect(told).toBeInstanceOf(UsageError);
  // A line for a lesson changed, one marked not known for one that may have been, none for one that was not.
  expect(logged.map((line) => line.saved ?? 'changed')).toEqual(row.told === 'yes' ? ['changed'] : row.told === 'not known' ? ['not known'] : []);
}

describe('what a change to a lesson in Google Drive is told as, and logged as, however Drive answers', () => {
  it.each(changing.map((row) => [name(row), row] as const))('%s', async (_, row) => {
    const place = await setUp(row);
    const { google, energy, lessons, store } = place;
    const file = google.files.get(energy)!;
    const { revision } = await store.read(energy);
    // Two looks at the lesson before it is sent: one before the steps are run, and one as late as can be.
    misbehave(place, row, 2, () => energy);
    const got = await settled(place, 'change_lesson', () => store.replace(energy, bytes(SENT), revision));

    const holding = google.files.get(energy);
    const holds: Holds = !holding ? 'no such file' : ({ [SENT]: 'what was sent', [BEFORE]: 'what it held before', [OTHER]: 'another save' } as const)[text(holding.revisions.at(-1)!.bytes)]!;
    expect(holds).toBe(row.holds);
    const sentTimes = () => file.revisions.filter((each) => text(each.bytes) === SENT).length;
    expect(sentTimes() === 1).toBe(row.truth);
    expectAgreeing(row, 'change_lesson', got, place.logged());

    // The same sent again, as the caller may when told it is not known, is saved at most once in all.
    await behave(place);
    const again = await store.replace(energy, bytes(SENT), revision).then(
      () => null,
      (error: unknown) => error,
    );
    // Saved by the call if it was, and by the second only over a lesson that holds the bytes read, as it did or does
    // again, which is that revision: the change is a whole lesson made from those bytes, so its steps are never put
    // over themselves. Never over a lesson saved since with other bytes.
    if (holding) expect(sentTimes()).toBe((row.truth ? 1 : 0) + (row.holds === 'what it held before' ? 1 : 0));
    // A lesson put in the bin or out of the folder is none of the lessons, as the caller was told.
    const among = holding && !holding.trashed && holding.parents.includes(lessons);
    if (row.truth && row.holds !== 'what it held before') expect((again as Error).message).toMatch(among ? /is not that revision, so nothing was saved/ : /There is no lesson/);
  });
});

describe('what the making of a lesson in Google Drive is told as, and logged as, however Drive answers', () => {
  it.each(making.map((row) => [name(row), row] as const))('%s', async (_, row) => {
    const place = await setUp(row);
    const { google, lessons, store } = place;
    // One look at the folder before the lesson is sent.
    misbehave(place, row, 1, () => google.named('Momentum.op', lessons)[0]?.id);
    const got = await settled(place, 'create_lesson', () => store.create('Momentum.op', bytes('momentum')));

    const ofTheName = google.named('Momentum.op', lessons).filter((each) => !each.trashed);
    const holds: Holds = ['nothing of the name', 'one lesson of the name', 'two lessons of the name'][ofTheName.length] as Holds;
    expect(holds).toBe(row.holds);
    // Anywhere in Drive, in the bin or moved out of the folder too.
    const made = () => [...google.files.values()].filter((each) => each.name === 'Momentum.op' && each.revisions.some((version) => text(version.bytes) === 'momentum'));
    expect(made().length === 1 || (row.look === 'no such file' && row.truth && !row.idIgnored)).toBe(row.truth);
    expectAgreeing(row, 'create_lesson', got, place.logged());
    if ('outcome' in got && got.outcome!.changed === 'yes') {
      // The id given is the lesson's, whatever id Drive was asked to make it with; or none, when Drive did not say it.
      expect(got.outcome!.id).toBe(row.notes.includes('noId') ? null : (made()[0]?.id ?? got.outcome!.id));
    }

    // The same made again, as the caller may when told it is not known, is made at most once among the lessons:
    // one put in the bin or out of the folder is none of them, as the caller was told, and may be made again.
    await behave(place);
    await store.create('Momentum.op', bytes('momentum')).catch(() => null);
    expect(made().filter((each) => !each.trashed && each.parents.includes(lessons)).length).toBeLessThanOrEqual(1);
  });
});

/**
 * What a table of single calls cannot hold: two stores on one Drive, as the
 * server and the app, or two servers, at the same moment; and Drive saving
 * an upload after saying its address had run out. Each says what each
 * caller is told and what Drive then holds.
 */
describe('two at once on one Google Drive, and a save Drive makes late', () => {
  const plain = { upload: 'saved with its MD5', look: 'not made' } as Row;
  const another = (place: Place) => DriveStore.on({ folder: place.lessons, access: new GoogleAccess(place.signInFile, place.google.endpoints, 20), drive: place.google.endpoints.drive, seconds: 10, maxBytes: 1024 * 1024 });
  const notesOf = (outcome: Outcome) => outcome.told.map((each) => each.of);

  it('both saving one lesson from one revision: both are told saved, the one saved first that it was saved over, the other that one came just before; Drive holds the second', async () => {
    const place = await setUp(plain);
    const { google, energy, store } = place;
    const other = another(place);
    const { revision } = await store.read(energy);
    // The first to send waits, so the other's looks find the lesson as it was and it is saved first; and the first
    // versions read wait, so that both are saved by then.
    google.misbehave('upload', { slow: 300 });
    google.misbehave('revisions', { slow: 600 });
    const [one, two] = await Promise.all([store.replace(energy, bytes('from one'), revision), other.replace(energy, bytes('from the other'), revision)]);
    const holds = text(google.files.get(energy)!.revisions.at(-1)!.bytes);
    const [last, first] = md5(holds) === one.revision ? [one, two] : [two, one];
    expect([first.changed, last.changed]).toEqual(['yes', 'yes']);
    expect(notesOf(first)).toEqual(['savedOver']);
    expect(notesOf(last)).toEqual(['cameBefore']);
    expect(google.files.get(energy)!.revisions.map((each) => text(each.bytes))).toEqual([BEFORE, holds === 'from one' ? 'from the other' : 'from one', holds]);
  });

  it('both making one name, at the same moment: both are made, each told of the other, and Drive holds two of the name, each with its own id', async () => {
    const place = await setUp(plain);
    const { google, lessons, store } = place;
    const other = another(place);
    // Neither is made until both have been sent, so that each one's last look for the name comes before either is made.
    let sent = 0;
    let bothSent!: () => void;
    const both = new Promise<void>((come) => (bothSent = come));
    const held = (): Promise<void> => ((sent += 1) === 2 && bothSent(), both);
    google.misbehave('upload', { held }, { held });
    const [one, two] = await Promise.all([store.create('Momentum.op', bytes('momentum')), other.create('Momentum.op', bytes('momentum'))]);
    expect([one.changed, two.changed]).toEqual(['yes', 'yes']);
    expect([notesOf(one), notesOf(two)]).toEqual([['twin'], ['twin']]);
    const made = google.named('Momentum.op', lessons);
    expect(made).toHaveLength(2);
    expect(new Set([one.id, two.id])).toEqual(new Set(made.map((each) => each.id)));
  });

  // What the server really does, seen on GitHub when the test above left the order to chance. Each looks for
  // another of the name once, as its own is made. The one made first looks before the other exists.
  it('both making one name, one made before the other: both are made, and only the one made later is told of the other', async () => {
    const place = await setUp(plain);
    const { google, lessons, store } = place;
    const other = another(place);
    // Neither is made until both have been sent. Then one is made, and its maker answered, before the other is made.
    let sent = 0;
    let bothSent!: () => void;
    const both = new Promise<void>((come) => (bothSent = come));
    let firstAnswered!: () => void;
    const first = new Promise<void>((come) => (firstAnswered = come));
    const held = async (): Promise<void> => {
      const mine = (sent += 1);
      if (mine === 2) bothSent();
      await both;
      if (mine === 2) await first;
    };
    google.misbehave('upload', { held }, { held });
    const answered: string[][] = [];
    const making = [store, other].map(async (each) => {
      const outcome = await each.create('Momentum.op', bytes('momentum'));
      answered.push(notesOf(outcome));
      firstAnswered();
      return outcome;
    });
    const [one, two] = await Promise.all(making);
    expect([one!.changed, two!.changed]).toEqual(['yes', 'yes']);
    // In the order they were answered: the first knows of no twin, and is not told later.
    expect(answered).toEqual([[], ['twin']]);
    expect(google.named('Momentum.op', lessons)).toHaveLength(2);
  });

  it('a save Drive makes after saying its address has run out, before the server looks: told saved', async () => {
    const place = await setUp(plain);
    const { google, energy, store } = place;
    const { revision } = await store.read(energy);
    google.misbehave('upload', { notYet: true }, { status: 404, reason: 'notFound' });
    // The two looks before it is sent, then Drive saves it just before the look after.
    google.misbehave('about', { slow: 0 }, { slow: 0 }, { before: () => google.commitWaiting() });
    const outcome = await store.replace(energy, bytes(SENT), revision);
    expect(outcome).toMatchObject({ changed: 'yes', revision: md5(SENT), told: [] });
    expect(text(google.files.get(energy)!.revisions.at(-1)!.bytes)).toBe(SENT);
  });

  it('a save Drive makes after saying its address has run out, once the server has looked: told not saved, as nothing had been then; sent again, it is refused, so never saved twice', async () => {
    const place = await setUp(plain);
    const { google, energy, store } = place;
    const { revision } = await store.read(energy);
    google.misbehave('upload', { notYet: true }, { status: 404, reason: 'notFound' });
    const outcome = await store.replace(energy, bytes(SENT), revision);
    expect(outcome.changed).toBe('no');
    // Drive saves it only now, which no look can see: a limit the README gives.
    google.commitWaiting();
    expect(text(google.files.get(energy)!.revisions.at(-1)!.bytes)).toBe(SENT);
    await expect(store.replace(energy, bytes(SENT), revision)).rejects.toThrow(/is not that revision, so nothing was saved/);
    expect(google.files.get(energy)!.revisions.filter((each) => text(each.bytes) === SENT)).toHaveLength(1);
  });
});

