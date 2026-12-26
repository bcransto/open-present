import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { TextObject } from '../../src/format';
import { FakeGoogle } from '../helpers/fake-google.ts';
import { buildPdf } from '../helpers/minimal-pdf';
import { WORDS } from '../../src/addons/drive-link/telling';
import { sampleLesson } from '../helpers/sample';
import { diskCalls, fakeDisk, readDiskFile, setDisk, storedCopies } from './helpers/disk';
import { settled, throughFakeGoogle } from './helpers/google';
import type { StandIn } from './helpers/google';
import { addText, boxes, importPdf, lessonName, lessonState, sheet } from './helpers/page';

/**
 * Lessons kept in Google Drive by the Drive add-on, as a teacher opens and saves them, in the real app, against a
 * Google of the tests' own. What is stood in for, and how far, is said in `helpers/google.ts`: Drive's API answers
 * as Drive does, the sign-in sends the page straight back, and Google's window for choosing in Drive is the app's
 * own code with the choice made by the test. Nothing here reaches the real Google, and nothing here shows what the
 * real one does.
 */

let google: FakeGoogle;
let standIn: StandIn;
/** The folder in the fake Drive the lessons here are in. */
let science: string;

test.beforeEach(async ({ context, page }) => {
  google = await FakeGoogle.start();
  standIn = await throughFakeGoogle(context, google, test.info().project.use.baseURL!);
  science = google.folder('Science', { visible: false });
  await fakeDisk(page);
});

test.afterEach(async () => {
  // Whatever the page asked of the stand-ins that the real Google is not known to take.
  expect(standIn.untrue).toEqual([]);
  await google.close();
});

const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
const NOT_FOUND =
  'Google Drive has no file for this link that you can open. It may not be shared with you. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';
/** What Save says when Drive has no such file for the account signed in. */
const NO_LONGER = `“Cells.op” is no longer in Google Drive, or you may no longer open it. If you signed in with an account other than your school one, choose File > Sign In to Google Again. ${SAVE_AS}`;
/** What the teacher is told of a lesson kept nowhere, when a lesson a link asked for is not opened over it. */
const KEPT_NOWHERE = 'The lesson in this window is kept nowhere yet: Save will keep it as a new file. ';
/** What the teacher is told when a file was made in Drive for a lesson that is not then kept in it. */
const NOT_KEPT = (name: string): string => `“${name}” is in Google Drive, in “Science”, as it was when it was sent. The lesson in this window is not kept there.`;
const CANNOT_SAVE = 'This lesson was saved by a newer version of OpenPresent, and this version cannot save it.';

const notice = (page: Page) => page.getByRole('alert').locator('span');
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

async function fileMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await menuItem(page, item).click();
}

/** Whether the File menu has an item, looked for with the menu open. */
async function fileMenuHas(page: Page, item: string): Promise<boolean> {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const has = (await menuItem(page, item).count()) > 0;
  await page.keyboard.press('Escape');
  return has;
}

/** A lesson of one page, with one text box, as the app writes it to a file. */
function lessonBytes(title: string): Uint8Array {
  const lesson = sampleLesson();
  lesson.title = title;
  lesson.pages[0]!.background = null;
  return writeLessonFile({ lesson, assets: new Map() });
}

/** Puts a lesson in the fake Drive, one the teacher has opened with the app before unless said. */
function inDrive(name: string, options: { visible?: boolean; driveId?: string; bytes?: Uint8Array; mimeType?: string } = {}): string {
  const title = name.replace(/\.op$/, '');
  return google.file(name, options.bytes ?? lessonBytes(title), {
    parent: science,
    visible: options.visible ?? true,
    ...(options.driveId ? { driveId: options.driveId } : {}),
    ...(options.mimeType ? { mimeType: options.mimeType } : {}),
  });
}

/** Every version of a file the fake Drive holds, oldest first. */
const versions = (id: string): Uint8Array[] => google.files.get(id)!.revisions.map((revision) => revision.bytes);
/** The words of the text boxes in a lesson file. */
const wordsIn = (bytes: Uint8Array): string[] =>
  readLessonFile(bytes).lesson.pages.flatMap((each) => each.objects.filter((object): object is TextObject => object.type === 'text').map((object) => object.text));

/** The words of the text boxes in a file on the fake disk, or none while the file is not there or is still being written. */
async function wordsOnDisk(page: Page, name: string): Promise<string[]> {
  const bytes = await readDiskFile(page, name);
  try {
    return bytes ? wordsIn(bytes) : [];
  } catch {
    return [];
  }
}

/**
 * Answers the browser's own questions as a teacher would, in order: true for OK, false for Cancel, and words
 * to type them into one that asks for some. One that no answer was given for is cancelled. Every question is
 * written down, so that a test says exactly which were asked.
 */
function questions(page: Page): { asked: string[]; answers: Array<boolean | string> } {
  const asked: string[] = [];
  const answers: Array<boolean | string> = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    const answer = answers.shift();
    if (answer === undefined || answer === false) void dialog.dismiss();
    else void dialog.accept(answer === true ? undefined : answer);
  });
  return { asked, answers };
}

/** Begins a text box at a point on the page and types into it, and leaves it being typed in: the words are not in the lesson yet. */
async function typeAndLeaveOpen(page: Page, x: number, y: number, words: string): Promise<void> {
  await page.keyboard.press('t');
  await sheet(page).click({ position: { x, y } });
  await page.keyboard.type(words);
  await expect(page.locator('.op-text-editor')).toHaveCount(1);
}

/** The address Drive opens the app with, when the teacher chooses Open with > OpenPresent on a file. */
const openWith = (id: string): string => `./?state=${encodeURIComponent(JSON.stringify({ ids: [id], action: 'open', userId: '108' }))}`;
const link = (id: string): string => `./?drive_id=${id}`;

/** Opens a lesson by its link, signing in on the way, and waits for it to be in the window. */
async function openLinked(page: Page, id: string): Promise<void> {
  await page.goto(link(id));
  await expect(lessonName(page)).toHaveText(google.files.get(id)!.name.replace(/\.op$/, ''));
  await expect(notice(page)).toHaveCount(0);
}

/** The app with the Drive add-on on already, as on a Mac that has opened a lesson from Drive before, and no lesson from Drive in it. */
async function appWithDriveOn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (localStorage.getItem('openpresent.addons') === null) localStorage.setItem('openpresent.addons', '["drive-link"]');
  });
  await page.goto('./');
  await expect.poll(() => fileMenuHas(page, 'Open from Google Drive…')).toBe(true);
}

/**
 * Waits until the browser holds this window's lesson with its changes, as it must before a reload can bring
 * them back, or before another window can take them up. It is this window's lesson as the window now shows it
 * that is waited for, by the words on its page: a copy that another window stored, or that this one stored
 * before its latest change, is not it.
 */
async function changesStored(page: Page): Promise<void> {
  const words = (await boxes(page).allTextContents()).map((each) => JSON.stringify(each).slice(1, -1));
  await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.dirty && words.every((each) => copy.lessonJson.includes(each)))).toBe(true);
}

const search = (page: Page): string => new URL(page.url()).search;

/**
 * Reloads a window whose lesson from Drive has changes that are not saved, and waits until the add-on is on again,
 * which is when the lesson is the Drive file's again. Until the add-on is on, the window knows nothing of Drive.
 */
async function reloadWithChanges(page: Page): Promise<void> {
  await page.reload();
  await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
}

test.describe('opening a lesson from Google Drive', () => {
  test('with Open with > OpenPresent signs in as the account Drive names, opens the lesson, and shows its link in the address', async ({ page }) => {
    const id = inDrive('Cells.op');
    await page.goto(openWith(id));
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expect(notice(page)).toHaveCount(0);
    await expect(lessonState(page)).toHaveCount(0);

    expect(standIn.signIns).toHaveLength(1);
    const asked = standIn.signIns[0]!.searchParams;
    expect(asked.get('login_hint')).toBe('108');
    expect(asked.get('hd')).toBe('carlisle.k12.ma.us');
    expect(asked.get('prompt')).toBeNull();

    // The token is not left in the address, and the address is the lesson's own link.
    expect(search(page)).toBe(`?drive_id=${id}`);
    expect(new URL(page.url()).hash).toBe('');
    // The add-on is on for the next window, and the token is nowhere another tab could read it.
    const kept = await page.evaluate(() => Object.entries(localStorage).map(([key, value]) => `${key}=${value}`).join('\n'));
    expect(kept).toContain('drive-link');
    expect(google.secretsIn(kept)).toEqual([]);
  });

  test('by its link, opens it, and a reload opens it again without going to Google', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    expect(standIn.signIns[0]!.searchParams.get('login_hint')).toBeNull();
    await page.reload();
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.signIns).toHaveLength(1);
    expect(google.count('media')).toBe(2);
    expect(search(page)).toBe(`?drive_id=${id}`);
  });

  test('in a shared drive opens and saves as any other', async ({ page }) => {
    const id = inDrive('Cells.op', { driveId: 'a-shared-drive' });
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id).at(-1)!)).toContain('Mitochondria');
  });

  test('by a link to a lesson the app may not see yet shows Google’s window with that lesson alone, and opens it once it is chosen there', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    standIn.choose = () => id;
    await page.goto(link(id));
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.windows).toHaveLength(1);
    expect(standIn.windows[0]!.title).toBe('Choose the lesson to open it');
    expect(standIn.windows[0]!.views).toEqual([{ viewId: 'all', set: { setFileIds: id } }]);
    expect(search(page)).toBe(`?drive_id=${id}`);
  });

  test('by a link to a lesson not chosen in Google’s window says Drive has none, and offers to sign in again with another account', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    await page.goto(link(id));
    await expect(notice(page)).toHaveText(NOT_FOUND);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(standIn.windows).toHaveLength(1);

    // Signed in again, Google is asked to let the teacher choose the account, and the link is tried again.
    standIn.choose = () => id;
    await fileMenu(page, 'Sign In to Google Again');
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.signIns).toHaveLength(2);
    expect(standIn.signIns[1]!.searchParams.get('prompt')).toBe('select_account');
    expect(standIn.signIns[1]!.searchParams.get('login_hint')).toBeNull();
  });

  test('with Open with as an account that cannot see it, then signed in again, no longer names that account to Google', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    await page.goto(openWith(id));
    await expect(notice(page)).toHaveText(NOT_FOUND);
    expect(standIn.signIns[0]!.searchParams.get('login_hint')).toBe('108');

    standIn.choose = () => id;
    await fileMenu(page, 'Sign In to Google Again');
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.signIns[1]!.searchParams.get('prompt')).toBe('select_account');

    // The next time the page goes to Google by itself, it is not for the account that could not see the file.
    google.expireAccessTokens();
    await page.reload();
    await expect.poll(() => standIn.signIns.length).toBe(3);
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.signIns[2]!.searchParams.get('login_hint')).toBeNull();
    expect(standIn.signIns[2]!.searchParams.get('prompt')).toBeNull();
  });

  test('where Google’s window cannot be fetched for a lesson the app may not see, says Drive has none', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    standIn.windowFetched = false;
    await page.goto(link(id));
    await expect(notice(page)).toHaveText(NOT_FOUND);
    expect(standIn.windows).toHaveLength(0);
  });

  test('that is no lesson, or a lesson that cannot be read, says so and leaves the window as it was', async ({ page }) => {
    const notes = google.file('Notes.txt', strToU8('Notes'), { parent: science });
    await page.goto(link(notes));
    await expect(notice(page)).toHaveText('“Notes.txt” is not an OpenPresent lesson.');
    expect(google.count('media')).toBe(0);

    const broken = inDrive('Broken.op', { bytes: strToU8('This is no zip.') });
    await page.goto(link(broken));
    await expect(notice(page)).toContainText('Broken.op: ');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(standIn.signIns).toHaveLength(1);
  });

  test('saved by a newer version opens read-only, and neither Save nor Save to Google Drive sends anything to Drive', async ({ page }) => {
    const newer = { ...sampleLesson(), formatVersion: 99 };
    newer.pages[0]!.background = null;
    const id = inDrive('Future.op', { bytes: zipSync({ 'lesson.json': strToU8(JSON.stringify(newer)) }) });
    const asked = questions(page);
    await page.goto(link(id));
    await expect(lessonName(page)).toHaveText('Future');
    await expect(lessonState(page)).toHaveText('Read-only');
    await expect(notice(page)).toContainText('newer version of OpenPresent');
    await expect(notice(page)).toContainText('read-only');

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(CANNOT_SAVE);
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText(CANNOT_SAVE);

    expect(versions(id)).toHaveLength(1);
    expect(google.count('start')).toBe(0);
    expect(asked.asked).toEqual([]);
    expect(standIn.windows).toEqual([]);
  });

  test('by an address that names no file says what is wrong with it, and goes nowhere', async ({ page }) => {
    await page.goto('./?drive_id=not%20an%20id!');
    await expect(notice(page)).toHaveText('This link’s drive_id, “not an id!”, is not a Google Drive file’s ID.');

    await page.goto(`./?state=${encodeURIComponent(JSON.stringify({ action: 'open', ids: [] }))}`);
    await expect(notice(page)).toHaveText('Google Drive opened OpenPresent without saying which lesson to open.');
    expect(search(page)).toBe('');

    expect(standIn.signIns).toEqual([]);
    expect(google.asked).toEqual([]);
  });

  test('when Google does not sign the teacher in says so, with Google’s word for why, and offers to sign in again', async ({ page }) => {
    const id = inDrive('Cells.op');
    standIn.signInGives = { refused: 'access_denied' };
    await page.goto(link(id));
    await expect(notice(page)).toHaveText('You were not signed in to Google (access_denied), so Google Drive cannot be used.');
    expect(search(page)).toBe(`?drive_id=${id}`);
    expect(google.asked).toEqual([]);

    standIn.signInGives = 'token';
    await fileMenu(page, 'Sign In to Google Again');
    await expect(lessonName(page)).toHaveText('Cells');
  });

  test('when Drive will not take the token Google has just given says so, and does not go to Google again', async ({ page }) => {
    const id = inDrive('Cells.op');
    standIn.signInGives = 'dead-token';
    await page.goto(link(id));
    await expect(notice(page)).toHaveText('Google signed you in, but Drive would not take it. Try opening the lesson again.');
    expect(standIn.signIns).toHaveLength(1);
  });

  test('once the sign-in has run out goes to Google again, and opens it', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    google.expireAccessTokens();
    await page.reload();
    await expect(lessonName(page)).toHaveText('Cells');
    await expect.poll(() => standIn.signIns.length).toBe(2);
    expect(google.count('media')).toBe(2);
  });

  // It once said "Save can be pressed again" of a lesson that was being opened.
  test('when Drive never answers, says so after half a minute, and says nothing of saving', async ({ page }) => {
    const id = inDrive('Cells.op');
    google.misbehave('about', { hang: true });
    await page.clock.install();
    await page.goto(link(id));
    await expect.poll(() => google.count('about')).toBe(1);
    await page.clock.fastForward(31_000);
    await expect(notice(page)).toHaveText('The lesson could not be opened from Google Drive: Google Drive did not answer in time.', { timeout: 10_000 });
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
  });

  test('that Drive is slow to answer is said to be opening only while it is: with the add-on turned off, the words go, and nothing is opened when Drive answers', async ({ page }) => {
    const id = inDrive('Cells.op');
    let answer = (): void => {};
    google.misbehave('about', { held: () => new Promise<void>((letGo) => (answer = letGo)) });
    await page.goto(link(id));
    await expect(notice(page)).toHaveText('Opening the lesson from Google Drive…');
    await expect.poll(() => google.count('about')).toBe(1);

    await fileMenu(page, 'Turn Off Google Drive');
    await expect(notice(page)).toHaveCount(0);
    answer();
    await expect.poll(() => google.count('about')).toBe(1);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(notice(page)).toHaveCount(0);
    expect(google.count('media')).toBe(0);
  });

  test('when Drive fails, refuses or cannot be reached says which, in Drive’s words, and leaves the window as it was', async ({ page }) => {
    const id = inDrive('Cells.op');
    google.misbehave('about', { status: 500 });
    await page.goto(link(id));
    await expect(notice(page)).toHaveText('The lesson could not be opened from Google Drive: Drive said backendError.');

    google.misbehave('about', { drop: true });
    await page.reload();
    await expect(notice(page)).toHaveText('The lesson could not be opened from Google Drive: Google Drive could not be reached.');

    google.misbehave('media', { status: 403, reason: 'downloadQuotaExceeded' });
    await page.reload();
    await expect(notice(page)).toHaveText('“Cells.op” could not be opened from Google Drive: Drive said downloadQuotaExceeded.');

    // Gone between being asked about and being fetched.
    google.misbehave('media', { status: 404, reason: 'notFound' });
    await page.reload();
    await expect(notice(page)).toHaveText(NOT_FOUND);

    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(standIn.signIns).toHaveLength(1);
    await page.reload();
    await expect(lessonName(page)).toHaveText('Cells');
  });

  test('over a lesson with changes that are not saved asks first, and kept waiting is opened with File > Open Linked Lesson', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await page.goto('./');
    await addText(page, 200, 300, 'Not saved yet');
    await changesStored(page);

    await page.goto(link(id));
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);
    expect(asked.asked).toEqual(['“Untitled Lesson” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
    await expect(boxes(page)).toHaveText('Not saved yet');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');

    asked.answers.push(true);
    await fileMenu(page, 'Open Linked Lesson');
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    expect(asked.asked).toHaveLength(2);

    // The item is in the menu only while a lesson waits.
    expect(await fileMenuHas(page, 'Open Linked Lesson')).toBe(false);
  });

  test('not opened over a lesson that is kept nowhere says what Save will do with that lesson, until the lesson is kept somewhere: saved with Save As to this Mac, the words go', async ({ page }) => {
    const id = inDrive('Cells.op');
    await page.goto('./');
    await addText(page, 200, 300, 'Not saved yet');
    await changesStored(page);
    await page.goto(link(id));
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);

    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('OnMac');
    await expect(lessonState(page)).toHaveCount(0);
    // Kept in a file on this Mac, the lesson is not said to be kept nowhere, nor Save to be going to make a new file of it.
    await expect(notice(page)).toHaveCount(0);
  });

  test('not opened says how to open it only while it can be opened so: with the add-on turned off, the item is out of the File menu and the words go', async ({ page }) => {
    const id = inDrive('Cells.op');
    questions(page);
    for (const keptOnThisMac of [false, true]) {
      await page.goto('./');
      await addText(page, 200, 300, 'Not saved yet');
      if (keptOnThisMac) {
        await page.keyboard.press('Meta+Shift+s');
        await expect(lessonState(page)).toHaveCount(0);
        await addText(page, 200, 400, 'Nor this');
      }
      await changesStored(page);
      await page.goto(link(id));
      await expect(notice(page)).toContainText('To open it, choose File > Open Linked Lesson, or open its link again.');

      await fileMenu(page, 'Turn Off Google Drive');
      await expect(notice(page)).toHaveCount(0);
      await page.getByRole('button', { name: 'File' }).click();
      await expect(page.getByRole('menuitem', { name: 'Open Linked Lesson' })).toHaveCount(0);
      await page.keyboard.press('Escape');
    }
  });

  test('left waiting, is still offered once the lesson in the window is saved on this Mac, and is then opened with no question', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await page.goto('./');
    await addText(page, 200, 300, 'Not saved yet');
    await changesStored(page);
    await page.goto(link(id));
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);

    // Saving is how a teacher gets ready.
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(await fileMenuHas(page, 'Open Linked Lesson')).toBe(true);
    await fileMenu(page, 'Open Linked Lesson');
    await expect(lessonName(page)).toHaveText('Cells');
    expect(asked.asked).toHaveLength(1);
    expect(await fileMenuHas(page, 'Open Linked Lesson')).toBe(false);
  });

  test('left waiting, is no longer offered once the lesson in the window is itself saved to Drive, whose link the address then shows', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Not saved yet');
    await changesStored(page);
    await page.goto(link(id));
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);
    expect(await fileMenuHas(page, 'Open Linked Lesson')).toBe(true);

    standIn.choose = () => science;
    asked.answers.push('Forces');
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    expect(search(page)).toBe(`?drive_id=${google.named('Forces.op', science)[0]!.id}`);
    await expect.poll(() => fileMenuHas(page, 'Open Linked Lesson')).toBe(false);
  });
});

test.describe('a lesson with changes that is kept nowhere, in a window opened by a Drive lesson’s link', () => {
  // As a tab is that was open on a Drive lesson with changes when the app was updated: what the browser stored of
  // the lesson then did not say whose it was, so it is a lesson kept nowhere under that lesson's address.
  test('is asked about once: kept, the teacher is told what Save will do with it, and a reload asks nothing more', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await page.goto('./');
    await addText(page, 200, 300, 'Unsaved work');
    await changesStored(page);

    await page.goto(link(id));
    await expect(notice(page)).toHaveText(
      `“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`,
    );
    expect(asked.asked).toEqual(['“Untitled Lesson” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
    // The address no longer asks for the lesson that was not opened.
    expect(search(page)).toBe('');

    await page.reload();
    await expect(boxes(page)).toHaveText('Unsaved work');
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await settled(page);
    expect(asked.asked).toHaveLength(1);
    await expect(notice(page)).toHaveCount(0);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(versions(id)).toHaveLength(1);
  });

  test('of another Drive file’s, kept, leaves the address naming that lesson’s own file', async ({ page }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    questions(page);
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);

    await page.goto(link(plants));
    await expect(notice(page)).toHaveText('“Plants.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
    expect(search(page)).toBe(`?drive_id=${cells}`);
  });
});

test.describe('a lesson with changes, when another lesson’s Drive file is opened', () => {
  // In each of these, taking the lesson in the window for the Drive file's would save one lesson over another with no question asked.
  test('from Drive itself, is not taken for the file chosen: the teacher is asked, and on Cancel Save still goes to its own file', async ({ page }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    const asked = questions(page);
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);

    standIn.choose = () => plants;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(notice(page)).toHaveText('“Plants.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
    expect(asked.asked).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them, and open “Plants.op”?']);
    expect(search(page)).toBe(`?drive_id=${cells}`);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(cells).at(-1)!)).toContain('Mitochondria');
    expect(versions(plants)).toHaveLength(1);
  });

  test('brought back by the browser under the app’s plain address, and replaced there by a new lesson, is not taken for the Drive file when its link is opened again', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);

    // The plain address names no lesson, so what the tab kept of the Drive file is dropped there.
    await page.goto('./');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mitochondria']);
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await addText(page, 200, 300, 'Another lesson altogether');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Another lesson altogether'))).toBe(true);

    await page.goto(link(id));
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);
    expect(asked.asked.at(-1)).toBe('“Untitled Lesson” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?');
    await expect(boxes(page)).toHaveText('Another lesson altogether');
    // Save does not send it to the Drive file: it is kept nowhere, and is asked a name for.
    await page.keyboard.press('Meta+s');
    await expect.poll(() => asked.asked.at(-1)).toBe('Save to Google Drive as:');
    expect(versions(id)).toHaveLength(1);
  });
});

test.describe('File > Open from Google Drive', () => {
  test('signs in first, then shows Google’s window with My Drive and the shared drives, and opens the lesson chosen', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    standIn.choose = () => id;
    await appWithDriveOn(page);
    expect(standIn.signIns).toEqual([]);

    await fileMenu(page, 'Open from Google Drive…');
    await expect(lessonName(page)).toHaveText('Cells');
    expect(standIn.signIns).toHaveLength(1);
    expect(standIn.windows).toHaveLength(1);
    expect(standIn.windows[0]!.title).toBe('Open a lesson from Google Drive');
    expect(standIn.windows[0]!.views).toEqual([
      { viewId: 'all', set: { setParent: 'root', setIncludeFolders: true } },
      { viewId: 'all', set: { setEnableDrives: true, setIncludeFolders: true } },
    ]);
    expect(search(page)).toBe(`?drive_id=${id}`);

    // Signed in already, the window is shown at once.
    const other = inDrive('Forces.op', { visible: false });
    standIn.choose = () => other;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(lessonName(page)).toHaveText('Forces');
    expect(standIn.signIns).toHaveLength(1);
    expect(search(page)).toBe(`?drive_id=${other}`);
  });

  test('closed without a choice changes nothing, and says nothing', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await fileMenu(page, 'Open from Google Drive…');
    await expect.poll(() => standIn.windows.length).toBe(1);
    await expect(notice(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Cells');
    expect(search(page)).toBe(`?drive_id=${id}`);
  });

  test('says so when Google’s window cannot be fetched, and fetches it the next time', async ({ page }) => {
    const id = inDrive('Cells.op');
    const other = inDrive('Forces.op', { visible: false });
    await openLinked(page, id);
    standIn.windowFetched = false;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(notice(page)).toHaveText('Google’s window for choosing in Drive could not be fetched. Check the network, and try again.');

    standIn.windowFetched = true;
    standIn.choose = () => other;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(lessonName(page)).toHaveText('Forces');
  });

  test('with changes not saved and no sign-in, keeps the lesson in the browser while the page is at Google, and asks before the one chosen replaces it', async ({ page }) => {
    const id = inDrive('Cells.op', { visible: false });
    standIn.choose = () => id;
    const asked = questions(page);
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Not saved yet');

    await fileMenu(page, 'Open from Google Drive…');
    await expect(notice(page)).toHaveText(`“Cells.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);
    expect(standIn.signIns).toHaveLength(1);
    await expect(boxes(page)).toHaveText('Not saved yet');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(asked.asked).toEqual(['“Untitled Lesson” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
  });
});

test.describe('Save on a lesson opened from Google Drive', () => {
  test('sends it to the same Drive file, whose bytes are exactly what Save As then writes to this Mac', async ({ page }) => {
    const id = inDrive('Cells.op');
    const before = { ...google.files.get(id)! };
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await expect(lessonState(page)).toHaveText('Edited');

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(versions(id)).toHaveLength(2);
    expect(wordsIn(versions(id)[1]!)).toEqual(['Kinetic energy', 'Mitochondria']);
    // Its name, its folder and its kind are as they were, and no second file was made.
    const now = google.files.get(id)!;
    expect([now.name, now.parents, now.mimeType]).toEqual([before.name, before.parents, before.mimeType]);
    expect(google.named('Cells.op', science)).toHaveLength(1);

    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(() => readDiskFile(page, 'Cells.op')).not.toBeNull();
    expect(Buffer.from((await readDiskFile(page, 'Cells.op'))!).equals(Buffer.from(versions(id)[1]!))).toBe(true);
  });

  test('takes in the words still being typed in a text box, and sends them', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await typeAndLeaveOpen(page, 200, 300, 'Still typing');

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Still typing']);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Still typing']);
  });

  test('leaves the file the kind Drive took it for, whatever that is', async ({ page }) => {
    // A lesson put in Drive by hand can be taken for a zip file, which it is.
    const id = inDrive('Cells.op', { mimeType: 'application/zip' });
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(versions(id)).toHaveLength(2);
    expect(google.files.get(id)!.mimeType).toBe('application/zip');
  });

  test('with nothing changed sends the bytes Drive held', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await page.keyboard.press('Meta+s');
    await expect.poll(() => versions(id).length).toBe(2);
    expect(Buffer.from(versions(id)[1]!).equals(Buffer.from(versions(id)[0]!))).toBe(true);
  });

  test('saves again and again to the one file, without going to Google', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One'], ['Kinetic energy', 'One', 'Two']]);
    expect(standIn.signIns).toHaveLength(1);
  });

  test('changed in Drive since it was opened asks before replacing it, and answered Cancel leaves Drive’s as it is', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    const theirs = lessonBytes('Theirs');
    google.saveElsewhere(id, theirs);

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(versions(id)).toHaveLength(2);
    expect(versions(id)[1]).toBe(theirs);
    expect(google.count('start')).toBe(0);

    // Asked again the next time, and answered OK, the window's lesson replaces it.
    asked.answers.push(true);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toHaveLength(2);
    expect(wordsIn(versions(id)[2]!)).toEqual(['Kinetic energy', 'Mine']);
    // It is saved now, and is no longer said not to be.
    await expect(notice(page)).toHaveCount(0);

    // What was saved is what is told from someone else's saving after it.
    await addText(page, 200, 400, 'More');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toHaveLength(2);
  });

  test('when Drive fails, refuses or cannot be reached says which, and the lesson stays Edited with Drive’s file as it was', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    const refused = async (said: string): Promise<void> => {
      await page.keyboard.press('Meta+s');
      await expect(notice(page)).toHaveText(said);
      await expect(lessonState(page)).toHaveText('Edited');
      await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
      expect(versions(id)).toHaveLength(1);
    };

    google.misbehave('about', { status: 500 });
    await refused(`“Cells.op” could not be saved to Google Drive: Drive said backendError. ${SAVE_AS}`);
    google.misbehave('about', { drop: true });
    await refused(`“Cells.op” could not be saved to Google Drive: Google Drive could not be reached. ${SAVE_AS}`);
    google.misbehave('start', { status: 403, reason: 'storageQuotaExceeded' });
    await refused(`“Cells.op” could not be saved to Google Drive: Drive said storageQuotaExceeded. ${SAVE_AS}`);
    google.misbehave('upload', { status: 503 });
    await refused(`“Cells.op” may not have been saved to Google Drive: Drive said backendError. ${SAVE_AS}`);

    // The teacher may now only look at it.
    google.files.get(id)!.canEdit = false;
    await refused(`You may look at “Cells.op” in Google Drive, but not change it. ${SAVE_AS}`);
    expect(google.count('start')).toBe(2);

    // It is taken out of Drive, or is no longer shared.
    google.files.get(id)!.visible = false;
    await refused(NO_LONGER);

    expect(standIn.signIns).toHaveLength(1);
  });

  test('when Drive says the teacher may change it and then refuses the saving, says so in Drive’s words', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.misbehave('about', { before: () => {} });
    google.misbehave('start', { before: () => (google.files.get(id)!.canEdit = false) });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” could not be saved to Google Drive: Drive said insufficientFilePermissions. ${SAVE_AS}`);
    expect(versions(id)).toHaveLength(1);
  });
});

test.describe('a lesson whose Drive file is not there for the account signed in, when it is saved', () => {
  test('is offered Sign In to Google Again, stays in the window Edited and stored, and is saved to its file once the right account is signed in', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);
    // As for an account that cannot see the file: Drive says there is none.
    google.files.get(id)!.visible = false;

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(NO_LONGER);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(await fileMenuHas(page, 'Sign In to Google Again')).toBe(true);

    google.files.get(id)!.visible = true;
    await fileMenu(page, 'Sign In to Google Again');
    await expect.poll(() => standIn.signIns.length).toBe(2);
    expect(standIn.signIns[1]!.searchParams.get('prompt')).toBe('select_account');
    // Back, the lesson is the teacher's still, with its changes, and is its file's.
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mitochondria']);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(google.count('media')).toBe(1);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Mitochondria']);
    expect(asked.asked).toEqual([]);
  });
});

test.describe('Sign In to Google Again, offered first for one lesson and then for another', () => {
  test('signs in again for the lesson in hand, and comes back to it', async ({ page }) => {
    const plants = inDrive('Plants.op', { visible: false });
    const cells = inDrive('Cells.op');
    // A link to a lesson this account cannot see, which offers the item for that lesson.
    await page.goto(link(plants));
    await expect(notice(page)).toHaveText(NOT_FOUND);
    // Then another lesson is opened and changed, and Drive has no such file when it is saved.
    standIn.choose = () => cells;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(lessonName(page)).toHaveText('Cells');
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);
    google.files.get(cells)!.visible = false;
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(NO_LONGER);

    google.files.get(cells)!.visible = true;
    const before = standIn.signIns.length;
    await fileMenu(page, 'Sign In to Google Again');
    await expect.poll(() => standIn.signIns.length).toBe(before + 1);
    expect(JSON.parse(standIn.signIns.at(-1)!.searchParams.get('state')!)).toMatchObject({ driveId: cells });
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mitochondria']);
    expect(search(page)).toBe(`?drive_id=${cells}`);
  });
});

test.describe('a lesson whose file is in the trash in Google Drive', () => {
  // By Drive's own account a file in the trash is still served and can still be saved over, and says it is trashed.
  // The stand-in does as that account says. It has not been seen on Drive itself.
  const IN_TRASH = '“Cells.op” is in the trash in Google Drive, so it was not saved. Restore it in Drive and save again, or choose File > Save to Google Drive… to keep this lesson as a new file.';

  test('is not saved into it: Save says where the file is and what to do, and the lesson is still Edited and still stored', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);
    google.files.get(id)!.trashed = true;

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(IN_TRASH);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(versions(id)).toHaveLength(1);
    expect(google.count('start')).toBe(0);
    expect((await storedCopies(page)).map((copy) => copy.dirty)).toEqual([true]);

    // Restored in Drive, it is saved as ever.
    google.files.get(id)!.trashed = false;
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(versions(id)).toHaveLength(2);
  });

  test('put there while the save was on its way is not called saved: the teacher is told the save went into the trash', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    // In the trash by the time the file is sent, after Drive has said it was not.
    google.misbehave('start', { before: () => void (google.files.get(id)!.trashed = true) });

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Cells.op” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash. Restore it in Drive, or choose File > Save to Google Drive… to keep this lesson as a new file.');
    await expect(lessonState(page)).toHaveText('Edited');
    // And the next Save is refused, without asking whether to replace what this window itself sent.
    const asked = questions(page);
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(IN_TRASH);
    expect(asked.asked).toEqual([]);
  });

  test('is not opened by its link: the teacher is told where it is', async ({ page }) => {
    const id = inDrive('Cells.op');
    google.files.get(id)!.trashed = true;
    await page.goto(link(id));
    await expect(notice(page)).toHaveText('“Cells.op” is in the trash in Google Drive. Restore it in Drive to open it here.');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(google.count('media')).toBe(0);
  });
});

test.describe('a window reloaded straight after a save to Drive', () => {
  for (const wait of [0, 300]) {
    test(`${wait} milliseconds after, has the lesson as it was saved: not Edited, and the next Save asks nothing about a change in Drive`, async ({ page }) => {
      const id = inDrive('Cells.op');
      const asked = questions(page);
      await openLinked(page, id);
      await addText(page, 200, 300, 'One');
      // Stored with its changes, as it is a moment after they are made, before it is saved.
      await changesStored(page);
      await page.keyboard.press('Meta+s');
      await expect(lessonState(page)).toHaveCount(0);
      // Fixed wait (time itself): the test is of a reload this long after a save, and of one with no wait at all.
      if (wait > 0) await page.waitForTimeout(wait);
      await page.reload();

      await expect(boxes(page)).toHaveText(['Kinetic energy', 'One']);
      await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
      await expect(lessonName(page)).toHaveText('Cells');
      await expect(notice(page)).toHaveCount(0);
      await expect(lessonState(page)).toHaveCount(0);
      await addText(page, 200, 400, 'Two');
      await page.keyboard.press('Meta+s');
      await expect(lessonState(page)).toHaveCount(0);
      expect(asked.asked).toEqual([]);
      expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'One', 'Two']);
    });
  }
});

test.describe('a save to Drive that takes a while', () => {
  test('marks as saved what it sent, and no more: words typed meanwhile are still Edited, still stored, and are in the next save', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });

    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('start')).toBe(1);
    await addText(page, 200, 400, 'Two');
    await expect.poll(() => versions(id).length, { timeout: 10_000 }).toBe(2);
    expect(wordsIn(versions(id)[1]!)).toEqual(['Kinetic energy', 'One']);

    await expect(lessonState(page)).toHaveText('Edited');
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.dirty, copy.lessonJson.includes('Two')])).toEqual([[true, true]]);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id)[2]!)).toEqual(['Kinetic energy', 'One', 'Two']);
  });

  test('does nothing to a lesson that was saved on this Mac meanwhile: it is kept there, under the name it has there', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('start')).toBe(1);

    await setDisk(page, { saveAs: 'Other.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(() => readDiskFile(page, 'Other.op')).not.toBeNull();
    await expect.poll(() => versions(id).length, { timeout: 10_000 }).toBe(2);
    // Once Drive's answer has been dealt with, which a later change is stored after.
    await addText(page, 200, 400, 'Two');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Two'))).toBe(true);

    await expect(lessonName(page)).toHaveText('Other');
    expect(search(page)).toBe('');
    expect((await storedCopies(page)).map((copy) => [(JSON.parse(copy.lessonJson) as { title: string }).title, copy.fileName, copy.elsewhere])).toEqual([['Other', 'Other.op', null]]);
  });

  test('and another that waited its turn: the one that waited is not made once the lesson has been saved on this Mac, and nothing is said of Drive', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await setDisk(page, { saveAs: 'Other.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('Other');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);

    // Drive has the first save and no more. The lesson is kept on this Mac, saved, and is not told that it is "no longer kept in Google Drive".
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One']]);
    expect(standIn.answered).toBe(answered + 1);
    await expect(lessonName(page)).toHaveText('Other');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
  });

  // It once ended with advice for "the lesson in this window", which by then was another lesson.
  test('that fails once another lesson is in the window says what happened to the lesson that failed, and gives no advice about the one in the window', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('about', { slow: 1500 });
    google.misbehave('upload', { status: 500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('about')).toBe(2);
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');

    await expect(notice(page)).toHaveText('“Cells.op” may not have been saved to Google Drive: Drive said backendError.', { timeout: 10_000 });
    expect(versions(id)).toHaveLength(1);
  });

  // One Drive file opened twice was once two places, and their saves did not wait for each other.
  test('of a lesson whose Drive file is then opened again in the window: a save of the lesson opened waits for it, Drive ends with the later, and the next Save asks nothing', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    google.misbehave('upload', { slow: 2000 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    standIn.choose = () => id;
    await fileMenu(page, 'Open from Google Drive…');
    await expect.poll(() => standIn.windows.length).toBe(1);
    await expect(lessonName(page)).toHaveText('Cells');
    await addText(page, 200, 300, 'Two');
    await page.keyboard.press('Meta+s');

    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    await settled(page);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy'], ['Kinetic energy', 'Two']]);
    await addText(page, 200, 400, 'Three');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Two', 'Three']);
  });

  // A notice that a save failed was once taken away by any save that worked, and the teacher never learned that the file on this Mac had nothing in it.
  test('that is recorded leaves a notice that a save to this Mac failed meanwhile, since that file still has nothing of the lesson', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;

    await page.evaluate(() => {
      FileSystemFileHandle.prototype.createWritable = async () => {
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      };
    });
    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    const failed = '“OnMac.op” could not be saved. Use Save As to save a copy somewhere else.';
    await expect(notice(page)).toHaveText(failed);

    // The save to Drive has ended and been recorded: the lesson is saved there, and is still said not to be in the file on this Mac.
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);
    await expect(lessonState(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(notice(page)).toHaveText(failed);
  });

  test('is finished before another save of the lesson is begun: Save pressed meanwhile is made after it, once, of the lesson as it then is, and asks nothing', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);

    // Three presses of Save while the first save is still on its way.
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await page.keyboard.press('Meta+s');
    await addText(page, 200, 500, 'Three');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });

    // Drive was sent the lesson twice, never two at once, and holds the latest last.
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One'], ['Kinetic energy', 'One', 'Two', 'Three']]);
    expect(asked.asked).toEqual([]);
    await expect(notice(page)).toHaveCount(0);
  });

  test('and another that waited its turn: the one that waited is not made of a new lesson put in the window meanwhile, and says nothing of it', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Brand new');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);

    // Drive has the first save and no more, and the new lesson is not told that it is "no longer kept in Google Drive".
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One']]);
    await expect(notice(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(boxes(page)).toHaveText('Brand new');
    expect(google.count('start')).toBe(1);
  });

  test('as a new file does not take back a lesson that the teacher has since saved on this Mac: the later choice of where to keep it stands', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;

    await addText(page, 200, 400, 'Two');
    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    // Saved on this Mac while Drive is still to answer: the window says so before Drive does.
    await expect(lessonName(page)).toHaveText('OnMac');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBeGreaterThan(answered);
    await settled(page);
    expect(wordsIn((await readDiskFile(page, 'OnMac.op'))!)).toEqual(['One', 'Two']);

    await expect(lessonName(page)).toHaveText('OnMac');
    expect(search(page)).toBe('');
    await expect(lessonState(page)).toHaveCount(0);
    // The teacher is told that the file was made in Drive, and is not left with a notice that it is still being saved.
    await expect(notice(page)).toHaveText(NOT_KEPT('Second.op'));
    // The file made in Drive is there, as it was sent. The lesson is not its.
    expect(versions(google.named('Second.op', science)[0]!.id).map(wordsIn)).toEqual([['One']]);
    await addText(page, 200, 500, 'Three');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    // That the file was made and is not the lesson's is as true after a change and a Save as before: it stays until it is dismissed.
    await expect(notice(page)).toHaveText(NOT_KEPT('Second.op'));
    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.fileName, copy.elsewhere])).toEqual([['OnMac.op', null]]);
  });

  test('as a new file, of a lesson changed meanwhile, is said to be saved as it was, and no longer once the next Save has saved all of it', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await addText(page, 200, 400, 'Two');
    await expect(notice(page)).toHaveText('“Second.op” is saved in Google Drive, in “Science”, as it was when it was sent. What has changed since is not saved yet.', { timeout: 10_000 });
    await expect(lessonState(page)).toHaveText('Edited');

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('of a lesson changed meanwhile is said to be saved as it was only while something is unsaved: the words go when a Save As to this Mac has saved all of it', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await addText(page, 200, 400, 'Two');
    await expect(notice(page)).toHaveText('“Second.op” is saved in Google Drive, in “Science”, as it was when it was sent. What has changed since is not saved yet.', { timeout: 10_000 });

    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('OnMac');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('of a lesson changed meanwhile is said to be saved as it was only while something is unsaved: the words go when the change is undone, and are not said again when it is redone', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await addText(page, 200, 400, 'Two');
    await expect(notice(page)).toHaveText('“Second.op” is saved in Google Drive, in “Science”, as it was when it was sent. What has changed since is not saved yet.', { timeout: 10_000 });
    await expect(lessonState(page)).toHaveText('Edited');

    await page.keyboard.press('Meta+z');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    await page.keyboard.press('Meta+Shift+z');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toHaveCount(0);
  });

  // Save pressed again while the file was being made once asked for a name again, and made a second file.
  test('as a new file, with Save pressed again while Drive makes the file, is followed by one save into that same file: nothing more is asked, and no second file is made', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await page.keyboard.press('Meta+s');

    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    await expect(lessonName(page)).toHaveText('Second');
    await settled(page);
    expect(asked.asked).toEqual(['Save to Google Drive as:']);
    expect(google.named('Second.op', science)).toHaveLength(1);
    expect(versions(google.named('Second.op', science)[0]!.id).map(wordsIn)).toEqual([['One'], ['One', 'Two']]);
    // The first save's notice, that what had changed since was not saved yet, went when the second was recorded.
    await expect(notice(page)).toHaveCount(0);
  });

  // Save pressed again once waited on that window's answer, for as long as the lesson was in the window: nothing was asked, said or saved.
  test('as a new file, whose folder window never says what was chosen, does not hold Save up: pressed again, the name is asked again, and what is then chosen is made', async ({ page }) => {
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    standIn.choose = () => new Promise<never>(() => {});
    asked.answers.push('First');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => standIn.windows.length).toBe(1);

    standIn.choose = () => science;
    asked.answers.push('Second');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Second');
    expect(asked.asked).toEqual(['Save to Google Drive as:', 'Save to Google Drive as:']);
    expect(google.named('Second.op', science)).toHaveLength(1);
    expect(google.named('First.op', science)).toHaveLength(0);
  });

  // The second press once joined the saves of whatever Drive lesson was in the window when the file was made, and let two of that lesson's saves go at once.
  test('as a new file, with Save pressed again, and then another Drive lesson opened before the file is made: that press does nothing to the other lesson, whose saves still follow one another', async ({ page }) => {
    const plants = inDrive('Plants.op');
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'One');
    standIn.choose = () => science;
    asked.answers.push('Second');
    // Drive is slow to make the new file, and slow to take each save of the other lesson.
    google.misbehave('upload', { slow: 3000 });
    google.misbehave('upload', { slow: 7000 });
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await page.keyboard.press('Meta+s');

    standIn.choose = () => plants;
    asked.answers.push(true);
    await fileMenu(page, 'Open from Google Drive…');
    await expect(lessonName(page)).toHaveText('Plants');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(2);
    // One more save of the other lesson waits its turn, and all of that before the new file is made.
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    expect(google.named('Second.op', science)).toHaveLength(0);
    // The new file is made about now, and the press that waited for it comes to its end.
    await expect.poll(() => google.named('Second.op', science).length, { timeout: 10_000 }).toBe(1);
    // Fixed wait (guess): for the press that waited on the new file to come to its end, which shows nothing. If it had not, the save below would only be one more that waits, and the test tries less.
    await page.waitForTimeout(200);
    await addText(page, 200, 500, 'Three');
    await page.keyboard.press('Meta+s');
    // All of that while the other lesson's first save is still on its way.
    expect(versions(plants)).toHaveLength(1);

    await expect(lessonState(page)).toHaveCount(0, { timeout: 20_000 });
    await settled(page);
    // Drive has the other lesson's saves one after the other, the latest last: the save under way, and one more for all that was pressed
    // meanwhile. The new file has only its own lesson.
    expect(versions(plants).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy'], ['Kinetic energy', 'Two', 'Three']]);
    expect(versions(google.named('Second.op', science)[0]!.id).map(wordsIn)).toEqual([['One']]);
    // Three files were sent in all: the new file, the save that was under way, and the one that followed it. Two saves let go at once would make four.
    expect(google.count('upload')).toBe(3);
    await expect(lessonName(page)).toHaveText('Plants');
  });

  test('as a new file does nothing to another lesson that is in the window by the time Drive answers: it is not called by the file’s name, nor saved over it', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Second lesson');

    asked.answers.push('Second');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('start')).toBe(1);
    // A new lesson, while the second is still on its way. It is asked about, since the second is not yet saved.
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Third lesson');
    await expect.poll(() => google.named('Second.op', science).length, { timeout: 10_000 }).toBe(1);
    const second = google.named('Second.op', science)[0]!.id;
    // Once Drive has answered, which the next thing asked of it follows.
    await expect.poll(() => google.count('upload')).toBe(1);

    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(search(page)).toBe('');
    // Save asks for a name: the third lesson is kept nowhere.
    asked.answers.push('Third');
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Third.op” is saved in Google Drive, in “Science”.');
    expect(versions(second).map(wordsIn)).toEqual([['Second lesson']]);
    expect(wordsIn(versions(google.named('Third.op', science)[0]!.id)[0]!)).toEqual(['Third lesson']);
  });
});

test.describe('a save to Drive that Drive never answers', () => {
  test('runs out of time and is told as a save that failed, the lesson still Edited, and Save pressed again then saves it', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await page.clock.install();
    await addText(page, 200, 300, 'One');
    // Drive takes the request that sends the file, and says nothing.
    google.misbehave('upload', { hang: true });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    // Pressed again meanwhile, as a teacher would: that save waits its turn.
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveCount(0);

    // Longer than a small lesson is given to reach Drive.
    await page.clock.fastForward(45_000);
    // Said as it is: trying again over the same link would go the same way, so the way out that is named is this Mac.
    await expect(notice(page)).toHaveText(
      `“Cells.op” may not have been saved to Google Drive: Google Drive did not answer in the time a file of this size is given. The connection may be too slow for it. ${SAVE_AS}`,
      { timeout: 10_000 },
    );
    // The save that waited was then made, and Drive took it.
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    // It is saved now, and is no longer said to have failed.
    await expect(notice(page)).toHaveCount(0);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One']]);
    expect(asked.asked).toEqual([]);
  });

  test('when it is the question before the file is sent that is never answered, says Drive did not answer, and the lesson is still Edited', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await page.clock.install();
    await addText(page, 200, 300, 'One');
    google.misbehave('about', { hang: true });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('about')).toBe(2);
    await page.clock.fastForward(31_000);
    await expect(notice(page)).toHaveText(`“Cells.op” could not be saved to Google Drive: Google Drive did not answer in time. ${SAVE_AS}`, { timeout: 10_000 });
    await expect(lessonState(page)).toHaveText('Edited');
    expect(versions(id)).toHaveLength(1);
  });

  // What the window had sent was once remembered only in the window, and a reload forgot it.
  test('made as the window is reloaded, which Drive took: the next Save, in the window that came back, asks nothing about a change in Drive', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    await changesStored(page);
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    // The window goes while the file is on its way. Drive takes it all the same.
    await reloadWithChanges(page);
    await expect.poll(() => versions(id).length, { timeout: 10_000 }).toBe(2);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'One']);
    await expect(lessonState(page)).toHaveText('Edited');

    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One'], ['Kinetic energy', 'One', 'Two']]);
  });

  test('made as the window is reloaded, and which someone else then saved over: the next Save still asks before replacing theirs', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    await changesStored(page);
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    await reloadWithChanges(page);
    await expect.poll(() => versions(id).length, { timeout: 10_000 }).toBe(2);
    google.saveElsewhere(id, lessonBytes('Theirs'));

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
  });

  test('but which Drive did take: the next Save asks nothing about a change in Drive, since what Drive holds is what this window sent', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    // Drive takes the file, and the answer never arrives.
    google.misbehave('upload', { lose: true });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” may not have been saved to Google Drive: Google Drive could not be reached. ${SAVE_AS}`);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'One']]);

    // More is typed, and Save pressed: Drive's file has changed since it was opened here, but only by this window's own save.
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'One', 'Two']);
  });

  test('and which someone else then saved over: the next Save still asks before replacing theirs', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { lose: true });
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toContainText('could not be reached');
    google.saveElsewhere(id, lessonBytes('Theirs'));

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
  });
});

test.describe('a sign-in that has run out while a lesson from Drive is saved', () => {
  const NOT_TAKEN = `Google signed you in, but Drive would not take it, so “Cells.op” was not saved. Choose File > Save to try again. ${SAVE_AS}`;

  test('takes the page to Google with the lesson kept in the browser, saves it when the page is back, and says so', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive.');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'Mine']]);
    // The lesson was not fetched again over the one in the window.
    expect(google.count('media')).toBe(1);
    expect(search(page)).toBe(`?drive_id=${id}`);
    expect(asked.asked).toEqual([]);

    // The save that follows goes to the same file, with no more signing in.
    await addText(page, 200, 400, 'More');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id)[2]!)).toEqual(['Kinetic energy', 'Mine', 'More']);
    expect(standIn.signIns).toHaveLength(2);
  });

  test('part-way, after Drive has said what the file is, does the same', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.misbehave('start', { status: 401, reason: 'authError' });

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive.');
    await expect(lessonState(page)).toHaveCount(0);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'Mine']]);
  });

  test('still asks, once the page is back, before replacing what someone else saved since the lesson was opened', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    const theirs = lessonBytes('Theirs');
    google.saveElsewhere(id, theirs);
    google.expireAccessTokens();

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id).at(-1)).toBe(theirs);
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
  });

  test('does not go to Google a second time when Drive will not take the new sign-in either, and says the lesson was not saved', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();
    // The save is turned down, since the token has run out. Back from Google, Drive turns the save down again.
    google.misbehave('about', { before: () => {} }, { status: 401, reason: 'authError' });

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(NOT_TAKEN);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id)).toHaveLength(1);
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
  });

  /** A lesson from Drive with a change, whose save went to Google and came back with a token Drive will not take. */
  async function saveThatFailed(page: Page): Promise<string> {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();
    standIn.signInGives = 'dead-token';
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(NOT_TAKEN);
    standIn.signInGives = 'token';
    return id;
  }

  test('when Google gives a token Drive will not take, says the save failed, and the lesson is in the window with its changes, not saved', async ({ page }) => {
    const id = await saveThatFailed(page);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id)).toHaveLength(1);
  });

  test('that failed leaves nothing that saves later by itself: a reload saves nothing, and goes nowhere', async ({ page }) => {
    const id = await saveThatFailed(page);
    await changesStored(page);
    await reloadWithChanges(page);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    await expect(lessonState(page)).toHaveText('Edited');
    // Whatever the page was going to ask of Google by itself, it has asked by now.
    await settled(page);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id)).toHaveLength(1);
    expect(google.count('start')).toBe(0);
  });

  test('that failed leaves the lesson the Drive file’s: Save pressed again goes to Google and saves to that same file', async ({ page }) => {
    const asked = questions(page);
    const id = await saveThatFailed(page);

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive.');
    await expect(lessonState(page)).toHaveCount(0);
    expect(standIn.signIns).toHaveLength(3);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'Mine']]);
    // No name was asked for, and no second file made.
    expect(asked.asked).toEqual([]);
    expect(google.named('Cells.op', science)).toHaveLength(1);
  });

  test('when Google does not sign the teacher in, says the lesson was not saved, saves nothing on a reload, and Save again saves to the same file', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();
    standIn.signInGives = { refused: 'access_denied' };

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`You were not signed in to Google (access_denied), so “Cells.op” was not saved. Choose File > Save to try again. ${SAVE_AS}`);
    await expect(lessonState(page)).toHaveText('Edited');
    await changesStored(page);

    standIn.signInGives = 'token';
    await reloadWithChanges(page);
    await settled(page);
    expect(standIn.signIns).toHaveLength(2);
    expect(versions(id)).toHaveLength(1);

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive.');
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'Mine']]);
    expect(asked.asked).toEqual([]);
    expect(google.named('Cells.op', science)).toHaveLength(1);
  });

  test('when Google does not sign the teacher in, says that Save will try again only while Save would: saved with Save As to this Mac, the words go', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();
    standIn.signInGives = { refused: 'access_denied' };
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`You were not signed in to Google (access_denied), so “Cells.op” was not saved. Choose File > Save to try again. ${SAVE_AS}`);

    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('OnMac');
    await expect(lessonState(page)).toHaveCount(0);
    // Save now writes the file on this Mac, and tries nothing with Drive.
    await expect(notice(page)).toHaveCount(0);
    expect(versions(id)).toHaveLength(1);
  });

  test('is the only trip to Google that saves: one made from the File menu, with a lesson from Drive that has changes, saves nothing', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    // The hour's sign-in has run out, as the tab knows it.
    await page.evaluate(() => sessionStorage.removeItem('open-present:drive-link:token'));

    const askedOfDrive = google.asked.length;
    await fileMenu(page, 'Open from Google Drive…');
    await expect.poll(() => standIn.windows.length).toBe(1);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(standIn.signIns).toHaveLength(2);
    await settled(page);
    // Nothing was saved, and Drive was not asked about the lesson either: the window has it, and the tab knows whose it is.
    expect(versions(id)).toHaveLength(1);
    expect(google.asked).toHaveLength(askedOfDrive);
    // It is the Drive file's still, and Save sends it there.
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(versions(id)).toHaveLength(2);
  });

  test('stays where it is, and says why, when the browser cannot hold the lesson meanwhile', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.expireAccessTokens();
    // The browser's storage takes nothing more, as when it is full.
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('Full.', 'QuotaExceededError');
      };
    });

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`You need to sign in to Google again, and this browser cannot hold “Cells.op” while you do. ${SAVE_AS}`);
    expect(standIn.signIns).toHaveLength(1);
    await expect(lessonState(page)).toHaveText('Edited');
  });
});

test.describe('a lesson from Drive with changes that are not saved', () => {
  test('comes back with them when the window is reloaded, still the Drive file’s, and is not fetched again', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    await changesStored(page);

    await reloadWithChanges(page);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(notice(page)).toHaveCount(0);
    expect(google.count('media')).toBe(1);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id)[1]!)).toEqual(['Kinetic energy', 'Mine']);
    expect(asked.asked).toEqual([]);
  });

  test('reloaded, is the Drive file’s again without Drive being asked, so that Save pressed at once, with Drive slow to answer, never offers to make a new file', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    await changesStored(page);
    const askedOfDrive = google.asked.length;

    google.misbehave('about', { slow: 2500 });
    await reloadWithChanges(page);
    expect(google.asked).toHaveLength(askedOfDrive);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0, { timeout: 10_000 });
    expect(asked.asked).toEqual([]);
    expect(versions(id).map(wordsIn)).toEqual([['Kinetic energy'], ['Kinetic energy', 'Mine']]);
    expect(google.named('Cells.op', science)).toHaveLength(1);
  });

  test('reloaded, when Drive then fails or no longer has the file, says so on Save, and makes no other file', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    await changesStored(page);
    await reloadWithChanges(page);

    google.misbehave('about', { status: 500, reason: 'backendError' }, { status: 404, reason: 'notFound' });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” could not be saved to Google Drive: Drive said backendError. ${SAVE_AS}`);
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(NO_LONGER);
    await expect(lessonState(page)).toHaveText('Edited');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mine']);
    expect(asked.asked).toEqual([]);
    expect(versions(id)).toHaveLength(1);
    expect(google.count('start')).toBe(0);
  });

  test('reloaded after someone else saved the file, still asks before replacing theirs', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    await changesStored(page);
    google.saveElsewhere(id, lessonBytes('Theirs'));

    await reloadWithChanges(page);
    await expect(lessonState(page)).toHaveText('Edited');
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
  });
});

test.describe('a lesson is taken for a Drive file’s only if it is that file’s lesson', () => {
  // In each of these, a lesson that is not the Drive file's was once taken for it, and Save wrote it over the file with no question.
  test('a lesson another window left unsaved is not brought into a window that is reloaded on a Drive lesson with no changes: the Drive lesson is opened, and the other is kept for a window of its own', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    // Another window, with a lesson that is never saved, is closed.
    const other = await context.newPage();
    await fakeDisk(other);
    await other.goto('./');
    await addText(other, 200, 300, 'Scratch, never saved');
    await changesStored(other);
    await other.close();

    await page.reload();
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(boxes(page)).toHaveText('Kinetic energy');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(versions(id).map(wordsIn)).not.toContainEqual(['Scratch, never saved']);

    // The lesson that was left is still there for a window opened afresh.
    const later = await context.newPage();
    await fakeDisk(later);
    await later.goto('./');
    await expect(boxes(later)).toHaveText('Scratch, never saved');
    await expect(lessonState(later)).toHaveText('Edited');
  });

  test('a Drive lesson’s unsaved changes, left by a window that closed, come back when that lesson is opened from Drive again, and not in a later window too', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Unsaved work');
    await changesStored(page);
    await page.close();

    // As a teacher does after the Mac restarts: back to Drive, and Open with on the lesson.
    const again = await context.newPage();
    await fakeDisk(again);
    const asked = questions(again);
    await again.goto(openWith(id));
    await expect(boxes(again)).toHaveText(['Kinetic energy', 'Unsaved work']);
    await expect(lessonName(again)).toHaveText('Cells');
    await expect(lessonState(again)).toHaveText('Edited');
    // Once the add-on is on, the lesson is its file's: the address is the file's own link.
    await expect.poll(() => new URL(again.url()).search).toBe(`?drive_id=${id}`);
    expect(google.count('media')).toBe(1);
    expect(asked.asked).toEqual([]);

    await addText(again, 200, 400, 'Later work');
    // A new window is not signed in, so the save goes to Google and back first.
    await again.keyboard.press('Meta+s');
    await expect(notice(again)).toHaveText('“Cells.op” is saved in Google Drive.');
    await expect(lessonState(again)).toHaveCount(0);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Unsaved work', 'Later work']);
    expect(asked.asked).toEqual([]);

    // The copy was taken up, not copied: no window opened later finds it.
    const later = await context.newPage();
    await fakeDisk(later);
    await later.goto('./');
    await expect(lessonName(later)).toHaveText('Untitled Lesson');
    await expect(boxes(later)).toHaveCount(0);
  });

  test('an older unsaved copy that another window left is not brought into a window that has the lesson saved, when that window is only reloaded; a window opened for the lesson afresh takes it up, and says so', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Stale work');
    await changesStored(page);
    // A second window opens the lesson, adds to it and saves, and the first is then closed with its work unsaved.
    const second = await context.newPage();
    await fakeDisk(second);
    const asked = questions(second);
    await second.goto(link(id));
    await expect(lessonName(second)).toHaveText('Cells');
    await addText(second, 200, 400, 'Saved from B');
    await second.keyboard.press('Meta+s');
    await expect(lessonState(second)).toHaveCount(0);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Saved from B']);
    await page.close();

    await second.reload();
    await expect(boxes(second)).toHaveText(['Kinetic energy', 'Saved from B']);
    await expect(lessonState(second)).toHaveCount(0);
    await expect(notice(second)).toHaveCount(0);
    expect(asked.asked).toEqual([]);

    // The unsaved work is not lost: a window opened for the lesson afresh has it, and is told what it is.
    const third = await context.newPage();
    await fakeDisk(third);
    const asking = questions(third);
    await third.goto(link(id));
    await expect(boxes(third)).toHaveText(['Kinetic energy', 'Stale work']);
    await expect(lessonState(third)).toHaveText('Edited');
    await expect(notice(third)).toHaveText(
      'This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.',
    );
    await third.keyboard.press('Meta+s');
    await expect.poll(() => asking.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
  });

  test('work that another window left is said to be a Drive file’s, which Save will ask before replacing, only while it is: saved with Save As to this Mac, the words go, and Save asks nothing', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Stale work');
    await changesStored(page);
    await page.close();
    const fresh = await context.newPage();
    await fakeDisk(fresh);
    const asked = questions(fresh);
    await fresh.goto(link(id));
    await expect(notice(fresh)).toHaveText('This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.');

    await setDisk(fresh, { saveAs: 'OnMac.op' });
    await fresh.keyboard.press('Meta+Shift+s');
    await expect(lessonName(fresh)).toHaveText('OnMac');
    await expect(lessonState(fresh)).toHaveCount(0);
    await expect(notice(fresh)).toHaveCount(0);
    await addText(fresh, 200, 400, 'Two');
    await fresh.keyboard.press('Meta+s');
    await expect(lessonState(fresh)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    expect(versions(id)).toHaveLength(1);
  });

  test('a tab that already had the app open, and then has a Drive lesson’s link put in its address, is no new window: it shows the lesson as Drive has it, and leaves the unsaved copy for one that is', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    const tab = await context.newPage();
    await fakeDisk(tab);
    await tab.goto('./');
    await expect(lessonName(tab)).toHaveText('Untitled Lesson');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Left behind');
    await changesStored(page);
    await page.close();

    await tab.goto(link(id));
    await expect(lessonName(tab)).toHaveText('Cells');
    await expect(boxes(tab)).toHaveText(['Kinetic energy']);
    await expect(lessonState(tab)).toHaveCount(0);
    await expect(notice(tab)).toHaveCount(0);

    const fresh = await context.newPage();
    await fakeDisk(fresh);
    await fresh.goto(link(id));
    await expect(boxes(fresh)).toHaveText(['Kinetic energy', 'Left behind']);
  });

  // Chrome's Duplicate gives the new tab a copy of what the first tab keeps, its name for itself among it. The first tab still has that name, so the copy takes another, and is a new window.
  test('a tab duplicated from a window that is still open is a window opened afresh: opened for a Drive lesson, it takes up the unsaved copy another window left', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    const other = await context.newPage();
    await fakeDisk(other);
    await other.goto('./');
    await addText(other, 200, 300, 'In the other window');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Left behind');
    await changesStored(page);
    await page.close();

    const name = await other.evaluate(() => sessionStorage.getItem('openpresent.window'));
    expect(name).not.toBeNull();
    const duplicate = await context.newPage();
    await fakeDisk(duplicate);
    await duplicate.addInitScript((copied) => {
      if (sessionStorage.getItem('openpresent.window') === null) sessionStorage.setItem('openpresent.window', copied!);
    }, name);
    await duplicate.goto(link(id));
    await expect(boxes(duplicate)).toHaveText(['Kinetic energy', 'Left behind']);
    await expect(notice(duplicate)).toHaveText('This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.');
    // It has a name of its own, and the window it was copied from has its own lesson still.
    expect(await duplicate.evaluate(() => sessionStorage.getItem('openpresent.window'))).not.toBe(name);
    await other.reload();
    await expect(boxes(other)).toHaveText(['In the other window']);
  });

  test('a window opened for one Drive lesson does not take up the unsaved copy of another Drive lesson, which a window opened plainly then has, and is told what it is', async ({ page, context }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Unsaved work');
    await changesStored(page);
    await page.close();

    const forPlants = await context.newPage();
    await fakeDisk(forPlants);
    const asked = questions(forPlants);
    await forPlants.goto(link(plants));
    await expect(lessonName(forPlants)).toHaveText('Plants');
    await expect(boxes(forPlants)).toHaveText('Kinetic energy');
    await expect(lessonState(forPlants)).toHaveCount(0);
    expect(asked.asked).toEqual([]);

    const plain = await context.newPage();
    await fakeDisk(plain);
    await plain.goto('./');
    await expect(boxes(plain)).toHaveText(['Kinetic energy', 'Unsaved work']);
    await expect(lessonName(plain)).toHaveText('Cells');
    await expect(notice(plain)).toHaveText('This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.');
    // Told once: a reload of that window has the lesson as its own, and says nothing.
    await plain.reload();
    await expect(boxes(plain)).toHaveText(['Kinetic energy', 'Unsaved work']);
    await expect.poll(() => new URL(plain.url()).search).toBe(`?drive_id=${cells}`);
    await expect(notice(plain)).toHaveCount(0);
  });

  test('a window opened for a Drive lesson that takes up its unsaved copy still leaves the next lesson another window left, saved on this Mac, for a window opened plainly', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    // First a lesson made from a PDF and saved on this Mac, in a window that is closed.
    await page.goto('./');
    await importPdf(page, 'Energy.pdf', buildPdf([{ width: 612, height: 792, gray: 0.9 }]));
    await expect(page.locator('canvas.op-background')).toBeVisible();
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.dirty, copy.fileName])).toEqual([[false, 'Energy.op']]);
    await page.close();
    // Then a Drive lesson with changes, in a window that is closed after it.
    const first = await context.newPage();
    await fakeDisk(first);
    await first.goto(link(id));
    await expect(lessonName(first)).toHaveText('Cells');
    await addText(first, 200, 300, 'Unsaved work');
    await expect.poll(async () => (await storedCopies(first)).some((copy) => copy.lessonJson.includes('Unsaved work'))).toBe(true);
    await first.close();

    const again = await context.newPage();
    await fakeDisk(again);
    await again.goto(link(id));
    await expect(boxes(again)).toHaveText(['Kinetic energy', 'Unsaved work']);

    const plain = await context.newPage();
    await fakeDisk(plain);
    await plain.goto('./');
    await expect(lessonName(plain)).toHaveText('Energy');
    await expect(plain.locator('canvas.op-background')).toBeVisible();
  });

  test('of two copies of a Drive lesson left with changes, the window opened for that lesson takes the newer, and the older is kept for another window', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Older work');
    await changesStored(page);
    const second = await context.newPage();
    await fakeDisk(second);
    await second.goto(link(id));
    await expect(lessonName(second)).toHaveText('Cells');
    await page.close();
    // Stored after the first window has gone, so that it is the later of the two.
    await addText(second, 200, 400, 'Newer work');
    await expect.poll(async () => (await storedCopies(second)).some((copy) => copy.lessonJson.includes('Newer work'))).toBe(true);
    await second.close();

    const again = await context.newPage();
    await fakeDisk(again);
    await again.goto(link(id));
    await expect(boxes(again)).toHaveText(['Kinetic energy', 'Newer work']);
    await expect(lessonState(again)).toHaveText('Edited');

    const plain = await context.newPage();
    await fakeDisk(plain);
    await plain.goto('./');
    await expect(boxes(plain)).toHaveText(['Kinetic energy', 'Older work']);
    await expect(lessonName(plain)).toHaveText('Cells');
  });

  test('a lesson another window left, saved on this Mac, is still there with its PDF pages for a window opened plainly, when a window opened for a Drive lesson comes first', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    // A lesson made from a PDF and saved to a file on this Mac, in a window that is closed. It has no changes, and is stored so that the next window picks up where this one left off.
    await page.goto('./');
    await importPdf(page, 'Energy.pdf', buildPdf([{ width: 612, height: 792, gray: 0.9 }]));
    await expect(page.locator('canvas.op-background')).toBeVisible();
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect.poll(async () => (await storedCopies(page)).map((copy) => [copy.dirty, copy.fileName, copy.assetPaths.length])).toEqual([[false, 'Energy.op', 1]]);
    await page.close();

    const linked = await context.newPage();
    await fakeDisk(linked);
    await linked.goto(link(id));
    await expect(lessonName(linked)).toHaveText('Cells');
    await expect(boxes(linked)).toHaveText('Kinetic energy');

    const plain = await context.newPage();
    await fakeDisk(plain);
    await plain.goto('./');
    await expect(lessonName(plain)).toHaveText('Energy');
    await expect(plain.locator('canvas.op-background')).toBeVisible();
    await expect(plain.getByRole('alert')).toHaveCount(0);
  });

  test('a new lesson made after the add-on is turned off is not taken for the Drive lesson that was in the window, on a reload', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await fileMenu(page, 'Turn Off Google Drive');
    // Turned off, the add-on leaves nothing that names the Drive file.
    await expect.poll(() => search(page)).toBe('');
    // The lesson is kept nowhere now, so it is not saved, and New Lesson asks before it is put aside.
    await expect(lessonState(page)).toHaveText('Edited');
    // Nothing in it changed, so the teacher is told why it is marked so, and that nothing is lost.
    await expect(notice(page)).toContainText('“Cells” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.');
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Another lesson altogether');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Another lesson altogether'))).toBe(true);

    await page.reload();
    await expect(boxes(page)).toHaveText('Another lesson altogether');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await page.keyboard.press('Meta+s');
    // It is kept nowhere, and the add-on is off: Save asks for a file on this Mac.
    await expect.poll(() => diskCalls(page)).toEqual([{ window: 'save', suggestedName: 'Untitled Lesson.op' }]);
    expect(versions(id)).toHaveLength(1);
    expect(asked.asked).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them?']);
  });

  test('a new lesson made after the add-on is turned off says nothing of the Drive lesson before it, when a link turns the add-on on again', async ({ page }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    const asked = questions(page);
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Mitochondria');
    await fileMenu(page, 'Turn Off Google Drive');
    asked.answers.push(true);
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Another lesson altogether');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Another lesson altogether'))).toBe(true);

    await page.goto(link(plants));
    await expect(notice(page)).toHaveText(`“Plants.op” was not opened. ${KEPT_NOWHERE}To open it, choose File > Open Linked Lesson, or open its link again.`);
    expect(asked.asked.at(-1)).toBe('“Untitled Lesson” has changes that are not saved.\n\nDiscard them, and open “Plants.op”?');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => asked.asked.at(-1)).toBe('Save to Google Drive as:');
    expect(versions(cells)).toHaveLength(1);
    expect(versions(plants)).toHaveLength(1);
  });

  test('a lesson from Drive with changes, in the window when the add-on is turned off, is saved as a lesson kept nowhere is, and is its file’s again when a reload of its link turns the add-on on', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => search(page)).toBe('');
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(lessonState(page)).toHaveText('Edited');
    // Changed again with the add-on off, so that what the browser stores of it is stored then.
    await addText(page, 200, 400, 'Nucleus');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Nucleus'))).toBe(true);

    // Opened by its link again, with the lesson and its changes still in the window.
    await page.goto(link(id));
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mitochondria', 'Nucleus']);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'Mitochondria', 'Nucleus']);
    expect(asked.asked).toEqual([]);
  });

  test('what the browser stores of a lesson says which Drive file it is the lesson of, at the version it was opened or last saved at, and says nothing once the lesson is kept on this Mac', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    const opened = google.files.get(id)!.revisions.at(-1)!.id;
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);
    const said = async () => (await storedCopies(page)).map((copy) => copy.elsewhere);
    expect(await said()).toMatchObject([{ by: 'drive-link', where: { file: { id, name: 'Cells.op', revision: opened } } }]);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Nucleus');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Nucleus'))).toBe(true);
    const saved = google.files.get(id)!.revisions.at(-1)!.id;
    expect(saved).not.toBe(opened);
    expect(await said()).toMatchObject([{ by: 'drive-link', where: { file: { id, revision: saved } } }]);

    // With the add-on off the lesson still says so. Saved on this Mac, it is kept there, and says nothing of Drive.
    await fileMenu(page, 'Turn Off Google Drive');
    await addText(page, 200, 500, 'Ribosome');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Ribosome'))).toBe(true);
    expect(await said()).toMatchObject([{ by: 'drive-link', where: { file: { id, revision: saved } } }]);
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonState(page)).toHaveCount(0);
    await addText(page, 200, 600, 'Vacuole');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Vacuole'))).toBe(true);
    expect(await said()).toEqual([null]);
  });

  test('a lesson from Drive with changes, left by a window that closed, is its Drive file’s still in the window that takes it up, and Save asks about a change in Drive as ever', async ({ page, context }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    await changesStored(page);
    await page.close();
    google.saveElsewhere(id, lessonBytes('Theirs'));

    const later = await context.newPage();
    await fakeDisk(later);
    const asked = questions(later);
    await later.goto('./');
    await expect(boxes(later)).toHaveText(['Kinetic energy', 'Mine']);
    await expect(lessonName(later)).toHaveText('Cells');
    await expect.poll(() => new URL(later.url()).search).toBe(`?drive_id=${id}`);
    await later.keyboard.press('Meta+s');
    await expect(notice(later)).toHaveText(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(asked.asked).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
  });

  test('a lesson from Drive with changes stays its file’s when another lesson’s link is opened in the window and the teacher keeps the changes', async ({ page }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    const asked = questions(page);
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Mitochondria');
    await changesStored(page);

    await page.goto(link(plants));
    await expect(notice(page)).toHaveText('“Plants.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
    expect(asked.asked).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them, and open “Plants.op”?']);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(cells).at(-1)!)).toContain('Mitochondria');
    expect(versions(plants)).toHaveLength(1);
    expect(asked.asked).toHaveLength(1);
  });

  test('a lesson from Drive with changes stays its file’s after a trip to Google for a linked lesson that the teacher then does not open', async ({ page }) => {
    const cells = inDrive('Cells.op');
    const plants = inDrive('Plants.op');
    const asked = questions(page);
    await openLinked(page, cells);
    await addText(page, 200, 300, 'Mitochondria');
    standIn.choose = () => plants;
    await fileMenu(page, 'Open from Google Drive…');
    await expect(notice(page)).toHaveText('“Plants.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');

    // The hour's sign-in has run out, as the tab knows it, so opening the linked lesson goes to Google first.
    await page.evaluate(() => sessionStorage.removeItem('open-present:drive-link:token'));
    await fileMenu(page, 'Open Linked Lesson');
    await expect.poll(() => standIn.signIns.length).toBe(2);
    await expect.poll(() => asked.asked.length).toBe(2);
    await expect(notice(page)).toHaveText('“Plants.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'Mitochondria']);

    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(wordsIn(versions(cells).at(-1)!)).toContain('Mitochondria');
    expect(versions(plants)).toHaveLength(1);
    // Never a name asked for, which is how a second file would begin.
    expect(asked.asked.filter((question) => question.startsWith('Save to Google Drive as'))).toEqual([]);
  });
});

test.describe('a lesson from Drive that is then kept somewhere else', () => {
  test('saved with Save As is kept on this Mac from then on, and the address no longer names the Drive file', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(() => search(page)).toBe('');

    await addText(page, 200, 300, 'On this Mac');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    await expect.poll(() => wordsOnDisk(page, 'Cells.op')).toEqual(['Kinetic energy', 'On this Mac']);
    expect(versions(id)).toHaveLength(1);
    expect(google.count('start')).toBe(0);
  });

  test('replaced by a new lesson is no longer the window’s, and Save asks where in Drive to keep the new one', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await fileMenu(page, 'New Lesson');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await expect.poll(() => search(page)).toBe('');

    await page.keyboard.press('Meta+s');
    await expect.poll(() => asked.asked).toEqual(['Save to Google Drive as:']);
    expect(versions(id)).toHaveLength(1);
    expect(await diskCalls(page)).toEqual([]);
  });
});

test.describe('File > Save to Google Drive', () => {
  test('signs in first with the lesson kept in the browser, asks its name and a folder, and makes the file there, where Save then keeps it', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    asked.answers.push('Cells');
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Mitochondria');

    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive, in “Science”.');
    expect(standIn.signIns).toHaveLength(1);
    expect(asked.asked).toEqual(['Save to Google Drive as:']);
    expect(standIn.windows).toHaveLength(1);
    expect(standIn.windows[0]!.title).toBe('Choose a folder for “Cells.op”');
    const folders = { setIncludeFolders: true, setSelectFolderEnabled: true, setMimeTypes: 'application/vnd.google-apps.folder' };
    expect(standIn.windows[0]!.views).toEqual([
      { viewId: 'folders', set: { ...folders, setParent: 'root' } },
      { viewId: 'folders', set: { ...folders, setEnableDrives: true } },
    ]);

    const made = google.named('Cells.op', science);
    expect(made).toHaveLength(1);
    const file = made[0]!;
    expect(file.revisions).toHaveLength(1);
    const saved = readLessonFile(file.revisions[0]!.bytes);
    expect(saved.lesson.title).toBe('Cells');
    expect(wordsIn(file.revisions[0]!.bytes)).toEqual(['Mitochondria']);
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(lessonState(page)).toHaveCount(0);
    expect(search(page)).toBe(`?drive_id=${file.id}`);

    // That it is saved is still said, and tells the teacher nothing new once the lesson is changed.
    await expect(notice(page)).toHaveText('“Cells.op” is saved in Google Drive, in “Science”.');
    await addText(page, 200, 400, 'Nucleus');
    await expect(notice(page)).toHaveCount(0);

    // From then on Save sends it to that file, and what Drive holds is what Save As then writes to this Mac.
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(file.revisions).toHaveLength(2);
    expect(wordsIn(file.revisions[1]!.bytes)).toEqual(['Mitochondria', 'Nucleus']);
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(() => readDiskFile(page, 'Cells.op')).not.toBeNull();
    expect(Buffer.from((await readDiskFile(page, 'Cells.op'))!).equals(Buffer.from(file.revisions[1]!.bytes))).toBe(true);
  });

  test('is what Save does with a lesson that is kept nowhere yet', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    asked.answers.push('Forces');
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Friction');

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    expect(google.named('Forces.op', science)).toHaveLength(1);
    expect(await diskCalls(page)).toEqual([]);
    // The file carries the name as the lesson's title, and so does the lesson in the window from then on.
    expect(readLessonFile(google.named('Forces.op', science)[0]!.revisions[0]!.bytes).lesson.title).toBe('Forces');
    await expect(lessonName(page)).toHaveText('Forces');
    await addText(page, 200, 500, 'Drag');
    await expect.poll(async () => (await storedCopies(page)).map((copy) => (JSON.parse(copy.lessonJson) as { title: string }).title)).toEqual(['Forces']);
  });

  test('whose folder cannot be asked for, because Google’s window cannot be fetched, is told as a save that failed: a Save As to this Mac that works takes the words away', async ({ page }) => {
    const asked = questions(page);
    asked.answers.push('Forces');
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Friction');
    standIn.windowFetched = false;
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('Google’s window for choosing in Drive could not be fetched. Check the network, and try again.');
    await expect(lessonState(page)).toHaveText('Edited');

    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect(lessonName(page)).toHaveText('OnMac');
    await expect(lessonState(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('whose folder cannot be asked for is still said so once the add-on is off, but not to try again, which would ask for a file on this Mac', async ({ page }) => {
    const asked = questions(page);
    asked.answers.push('Forces');
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Friction');
    standIn.windowFetched = false;
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('Google’s window for choosing in Drive could not be fetched. Check the network, and try again.');
    await fileMenu(page, 'Turn Off Google Drive');
    await expect(notice(page)).toHaveText(`Google’s window for choosing in Drive could not be fetched. ${SAVE_AS}`);
  });

  test('as Save does it, takes in the words still being typed in a text box, and they are in the file made', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    asked.answers.push('Forces');
    // Signed in already, so that the page does not go to Google with the text box open.
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await typeAndLeaveOpen(page, 200, 300, 'Still typing');

    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    expect(wordsIn(versions(google.named('Forces.op', science)[0]!.id)[0]!)).toEqual(['Still typing']);
  });

  test('with its name not given, takes in the words still being typed all the same, so the lesson is marked as changed', async ({ page }) => {
    questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await typeAndLeaveOpen(page, 200, 300, 'Still typing');

    await page.keyboard.press('Meta+s');
    await expect(page.locator('.op-text-editor')).toHaveCount(0);
    await expect(boxes(page)).toHaveText('Still typing');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(google.count('start')).toBe(0);
  });

  test('gives the file a lesson’s name whatever is typed: one ending, and nothing a file name cannot hold', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    const id = inDrive('Cells.op');
    await openLinked(page, id);

    asked.answers.push('Forces.OP');
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    asked.answers.push('Push/Pull');
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Push-Pull.op” is saved in Google Drive, in “Science”.');
    asked.answers.push('');
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Untitled Lesson.op” is saved in Google Drive, in “Science”.');

    // Each was offered the name of the lesson in the window, and each is a new file: the one it was opened from is as it was.
    expect(asked.asked).toEqual(['Save to Google Drive as:', 'Save to Google Drive as:', 'Save to Google Drive as:']);
    expect(versions(id)).toHaveLength(1);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    const last = google.named('Untitled Lesson.op', science)[0]!;
    expect(search(page)).toBe(`?drive_id=${last.id}`);
    await addText(page, 200, 300, 'Kept in the new file');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(last.revisions).toHaveLength(2);
    expect(versions(id)).toHaveLength(1);
  });

  test('with its name not given, or no folder chosen, makes nothing and says nothing', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    const files = google.files.size;

    await fileMenu(page, 'Save to Google Drive…');
    await expect.poll(() => asked.asked.length).toBe(1);
    expect(standIn.windows).toHaveLength(0);

    asked.answers.push('Forces');
    await fileMenu(page, 'Save to Google Drive…');
    await expect.poll(() => standIn.windows.length).toBe(1);
    await expect(notice(page)).toHaveCount(0);
    expect(google.files.size).toBe(files);
    expect(google.count('start')).toBe(0);
    await expect(lessonName(page)).toHaveText('Cells');
    expect(search(page)).toBe(`?drive_id=${id}`);
  });

  test('whose making Drive answered, with the answer lost, is that file’s, made once', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    await openLinked(page, inDrive('Cells.op'));
    await addText(page, 200, 300, 'Mine');
    const files = google.files.size;
    asked.answers.push('Forces');
    google.misbehave('upload', { lose: true });
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    await expect(lessonName(page)).toHaveText('Forces');
    expect(google.files.size).toBe(files + 1);
  });

  test('when Drive refuses or fails says which, and the lesson is kept where it was', async ({ page }) => {
    standIn.choose = () => science;
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    const files = google.files.size;

    asked.answers.push('Forces');
    google.misbehave('start', { status: 404, reason: 'notFound' });
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText(`“Forces.op” could not be saved to Google Drive: Drive has no such folder for you now. ${SAVE_AS}`);

    asked.answers.push('Forces');
    google.misbehave('start', { status: 403, reason: 'storageQuotaExceeded' });
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText(`“Forces.op” could not be saved to Google Drive: Drive said storageQuotaExceeded. ${SAVE_AS}`);

    asked.answers.push('Forces');
    google.misbehave('start', { drop: true });
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText(`“Forces.op” could not be saved to Google Drive: Google Drive could not be reached. ${SAVE_AS}`);

    expect(google.files.size).toBe(files);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(search(page)).toBe(`?drive_id=${id}`);
    // The lesson is still its first file's, and is saved there under that file's name.
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(readLessonFile(versions(id)[1]!).lesson.title).toBe('Cells');
  });

  test('when the sign-in runs out as the file is made goes to Google with the lesson kept in the browser, and asks its name and folder again', async ({ page }) => {
    standIn.choose = () => science;
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'Mine');
    google.misbehave('start', { status: 401, reason: 'authError' });

    asked.answers.push('Forces', 'Forces');
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    expect(standIn.signIns).toHaveLength(2);
    expect(asked.asked).toEqual(['Save to Google Drive as:', 'Save to Google Drive as:']);
    expect(standIn.windows).toHaveLength(2);
    expect(wordsIn(google.named('Forces.op', science)[0]!.revisions[0]!.bytes)).toEqual(['Kinetic energy', 'Mine']);
    expect(versions(id)).toHaveLength(1);
  });

  test('of a lesson kept nowhere, when Drive refuses, leaves it kept nowhere', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    asked.answers.push('Forces');
    await appWithDriveOn(page);
    await addText(page, 200, 300, 'Friction');
    await fileMenu(page, 'Save to Google Drive…');
    await expect(notice(page)).toHaveText('“Forces.op” is saved in Google Drive, in “Science”.');
    // Kept nowhere again, and signed in.
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Gravity');

    asked.answers.push('Weight');
    google.misbehave('start', { status: 403, reason: 'storageQuotaExceeded' });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText(`“Weight.op” could not be saved to Google Drive: Drive said storageQuotaExceeded. ${SAVE_AS}`);
    await expect(lessonState(page)).toHaveText('Edited');
    expect(search(page)).toBe('');
    expect(google.named('Weight.op', science)).toEqual([]);
    // Nothing was saved under the name typed, so the lesson is not called by it, here or in what the browser stores of it.
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    await addText(page, 200, 500, 'Mass');
    await expect.poll(async () => (await storedCopies(page)).map((copy) => (JSON.parse(copy.lessonJson) as { title: string }).title)).toEqual(['Untitled Lesson']);
  });
});

test.describe('the Google Drive add-on turned off while Drive is answering', () => {
  test('as a lesson is opened, does not open it when the answer comes', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await fileMenu(page, 'New Lesson');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');

    standIn.choose = () => id;
    google.misbehave('about', { slow: 1500 });
    await fileMenu(page, 'Open from Google Drive…');
    await expect(notice(page)).toHaveText('Opening the lesson from Google Drive…');
    await expect.poll(() => google.count('about')).toBe(2);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    // Drive's slow answer has come, and whatever the page did with it is done.
    await expect.poll(() => standIn.answered).toBe(answered + 1);
    await settled(page);
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(google.count('media')).toBe(1);
    expect(search(page)).toBe('');
  });

  test('as a lesson is opened by its link, stays off when the page is loaded again: the link is out of the address', async ({ page }) => {
    await appWithDriveOn(page);
    let goOn!: () => void;
    const waiting = new Promise<void>((done) => (goOn = done));
    google.misbehave('about', { held: () => waiting });
    await page.goto(link(inDrive('Cells.op')));
    await expect(notice(page)).toHaveText('Opening the lesson from Google Drive…');
    await fileMenu(page, 'Turn Off Google Drive');
    expect(search(page)).toBe('');
    goOn();
    await page.reload();
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
    expect(await fileMenuHas(page, 'Save to Google Drive…')).toBe(false);
  });

  test('as a lesson is made in Drive, does not take the window’s lesson for that file when the answer comes', async ({ page }) => {
    standIn.choose = () => science;
    const asked = questions(page);
    asked.answers.push('Forces');
    await openLinked(page, inDrive('Cells.op'));
    await fileMenu(page, 'New Lesson');
    await addText(page, 200, 300, 'Friction');

    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('Saving “Forces.op” to Google Drive…');
    // The file itself is on its way, which Drive is slow to answer: every answer before that one has come.
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    // Drive's slow answer has come, and whatever the page did with it is done.
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);
    expect(google.named('Forces.op', science)).toHaveLength(1);
    // The file is in Drive, and the window's lesson is not said to be saved, nor to be that file's.
    await expect(lessonState(page)).toHaveText('Edited');
    expect(search(page)).toBe('');
    // The teacher is told that the file was made, and is not left with a notice that it is still being saved.
    await expect(notice(page)).toHaveText(NOT_KEPT('Forces.op'));
  });
});

test.describe('the Google Drive add-on turned off while a lesson is saved to its Drive file', () => {
  test('leaves the lesson knowing the file as that save left it: once the add-on is on again, Save asks nothing about a change in Drive', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);
    expect(versions(id)).toHaveLength(2);

    // Changed again, and stored as it then is, with the add-on off.
    await addText(page, 200, 400, 'Two');
    await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes('Two'))).toBe(true);
    const saved = google.files.get(id)!.revisions.at(-1)!.id;
    expect((await storedCopies(page)).map((copy) => copy.elsewhere)).toMatchObject([{ where: { file: { id, revision: saved } } }]);

    await page.goto(link(id));
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'One', 'Two']);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'One', 'Two']);
  });
});

test('the Google Drive add-on turned off while a save asks Drive, which then says the sign-in has run out: the page stays, the add-on stays off, and the teacher is told', async ({ page }) => {
  const id = inDrive('Cells.op');
  await openLinked(page, id);
  await addText(page, 200, 300, 'One');
  const signIns = standIn.signIns.length;
  let goOn!: () => void;
  const waiting = new Promise<void>((done) => (goOn = done));
  google.misbehave('about', { held: () => waiting, status: 401 });
  const asks = google.count('about');
  await page.keyboard.press('Meta+s');
  await expect.poll(() => google.count('about')).toBe(asks + 1);
  await fileMenu(page, 'Turn Off Google Drive');
  goOn();
  await expect(notice(page)).toHaveText(`Google Drive was turned off before “Cells.op” was saved there. ${SAVE_AS}`);
  await settled(page);
  expect(standIn.signIns).toHaveLength(signIns);
  expect(versions(id)).toHaveLength(1);
  expect(await fileMenuHas(page, 'Save to Google Drive…')).toBe(false);
});

// Each of these once came out otherwise. Turning the add-on off is no choice of the teacher's about where the lesson is kept, and undoes none.
test.describe('the Google Drive add-on turned off while a save is under way', () => {
  test('with nothing under way says that the lesson is kept nowhere and that Save will ask where, through a change to the lesson, until it is dismissed; and it does not come back', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await fileMenu(page, 'Turn Off Google Drive');
    await expect(notice(page)).toHaveText(WORDS.keptNoLonger('Cells').text);
    await addText(page, 200, 300, 'One');
    await page.keyboard.press('Meta+z');
    await expect(notice(page)).toHaveText(WORDS.keptNoLonger('Cells').text);

    await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Two');
    await expect(boxes(page)).toHaveCount(2);
    await expect(notice(page)).toHaveCount(0);
  });

  test('to a file on this Mac, chosen with Save As: the lesson is kept in that file once it is written, by its name, and is saved', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    await page.evaluate(() => {
      const createWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async function (...options) {
        const stream = await createWritable.apply(this, options);
        const close = stream.close.bind(stream);
        stream.close = async () => {
          // Fixed wait (stand-in): a disk that is slow on purpose, so that the add-on can be turned off while the file is written.
          await new Promise((done) => setTimeout(done, 1500));
          await close();
        };
        return stream;
      };
    });
    await setDisk(page, { saveAs: 'OnMac.op' });
    await page.keyboard.press('Meta+Shift+s');
    await expect.poll(async () => (await diskCalls(page)).length).toBe(1);
    await fileMenu(page, 'Turn Off Google Drive');
    await expect(lessonState(page)).toHaveText('Edited');
    // The lesson is on its way to a file: Save would go into it and ask nothing, so that Save will ask where is not said.
    await expect(notice(page)).toHaveCount(0);

    await expect(lessonName(page)).toHaveText('OnMac', { timeout: 10_000 });
    await expect(lessonState(page)).toHaveCount(0);
    // Kept in a file now, the lesson is not said to be kept nowhere, nor Save to be going to ask where: it asks nothing.
    await expect(notice(page)).toHaveCount(0);
    await addText(page, 200, 400, 'Two');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect((await diskCalls(page)).length).toBe(1);
    expect(versions(id)).toHaveLength(1);
  });

  test('to the lesson’s Drive file, and the change then undone: the lesson is kept nowhere and is marked Edited, since Drive holds the word that was undone', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);
    expect(wordsIn(versions(id).at(-1)!)).toEqual(['Kinetic energy', 'One']);

    await page.keyboard.press('Meta+z');
    await expect(boxes(page)).toHaveText(['Kinetic energy']);
    await expect(lessonState(page)).toHaveText('Edited');
  });
});

test.describe('the Google Drive add-on turned off while a lesson is saved, and nothing changed after', () => {
  test('has what the browser stores of the lesson say the file as that save left it, so a window opened on it again asks nothing at Save', async ({ page }) => {
    const id = inDrive('Cells.op');
    const asked = questions(page);
    await openLinked(page, id);
    await addText(page, 200, 300, 'One');
    await changesStored(page);
    google.misbehave('upload', { slow: 1500 });
    await page.keyboard.press('Meta+s');
    await expect.poll(() => google.count('upload')).toBe(1);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => standIn.answered, { timeout: 10_000 }).toBe(answered + 1);
    await settled(page);

    // Nothing more is typed. What is stored says the version the save left, not the one the lesson was opened at.
    const saved = google.files.get(id)!.revisions.at(-1)!.id;
    await expect.poll(async () => (await storedCopies(page)).map((copy) => copy.elsewhere)).toMatchObject([{ where: { file: { id, revision: saved } } }]);

    await page.goto(link(id));
    await expect.poll(() => fileMenuHas(page, 'Save to Google Drive…')).toBe(true);
    await expect(boxes(page)).toHaveText(['Kinetic energy', 'One']);
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked.asked).toEqual([]);
  });
});

test.describe('the Google Drive add-on turned off as a page comes back from Google signed in', () => {
  test('while the lesson it came back for is opened, does not go on to show Google’s window, which the teacher asked for before it was turned off', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    // The hour's sign-in has run out, as the tab knows it, so Open from Google Drive goes to Google first.
    await page.evaluate(() => sessionStorage.removeItem('open-present:drive-link:token'));
    google.misbehave('about', { slow: 1500 });
    await fileMenu(page, 'Open from Google Drive…');
    await expect.poll(() => standIn.signIns.length).toBe(2);
    await expect(notice(page)).toHaveText('Opening the lesson from Google Drive…');
    await expect.poll(() => google.count('about')).toBe(2);
    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => standIn.answered).toBe(answered + 1);
    await settled(page);
    expect(standIn.windows).toEqual([]);
    expect(google.count('media')).toBe(1);
  });

  test('while the settings are matched with Drive, does not go on to show Google’s window either', async ({ page }) => {
    const id = inDrive('Cells.op');
    await openLinked(page, id);
    // This Mac keeps its settings in Drive too, so a page that comes back signed in matches them.
    await fileMenu(page, 'Settings…');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Keep in Google Drive' }).click();
    await expect(settings.locator('.matched')).toContainText('Matched with Google Drive at');
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();

    await page.evaluate(() => sessionStorage.removeItem('open-present:drive-link:token'));
    google.misbehave('list', { slow: 1500 });
    await fileMenu(page, 'Open from Google Drive…');
    await expect.poll(() => standIn.signIns.length).toBe(2);
    // Back, the lesson is opened again, and then the settings are asked for, slowly.
    await expect(lessonName(page)).toHaveText('Cells');
    await expect.poll(() => google.count('list')).toBeGreaterThan(1);

    const answered = standIn.answered;
    await fileMenu(page, 'Turn Off Google Drive');
    await expect.poll(() => standIn.answered).toBeGreaterThan(answered);
    await settled(page);
    expect(standIn.windows).toEqual([]);
  });
});

test.describe('the Google Drive add-on turned off', () => {
  test('takes its items out of the File menu, and Save asks for a file on this Mac again', async ({ page }) => {
    await appWithDriveOn(page);
    await fileMenu(page, 'Turn Off Google Drive');
    expect(await fileMenuHas(page, 'Open from Google Drive…')).toBe(false);
    expect(await fileMenuHas(page, 'Save to Google Drive…')).toBe(false);

    await addText(page, 200, 300, 'On this Mac');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => diskCalls(page)).toEqual([{ window: 'save', suggestedName: 'Untitled Lesson.op' }]);
    expect(standIn.signIns).toEqual([]);
  });
});
