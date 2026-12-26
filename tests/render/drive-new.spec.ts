import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import { FakeGoogle } from '../helpers/fake-google.ts';
import type { FakeFile } from '../helpers/fake-google.ts';
import { sampleLesson } from '../helpers/sample';
import { fakeDisk, setDisk, storedCopies } from './helpers/disk';
import { settled, throughFakeGoogle } from './helpers/google';
import type { StandIn } from './helpers/google';
import { addText, boxes, lessonName, lessonState, sheet } from './helpers/page';

/**
 * Google Drive's New > OpenPresent, in the real app, against a Google of the tests' own (`helpers/google.ts`).
 * The address Drive opens the app with is the one Google's guide gives:
 * https://developers.google.com/workspace/drive/api/guides/integrate-create. Whether the real Drive then lets
 * the app make a file in the folder it names is not known here: both ways are tried.
 */

let google: FakeGoogle;
let standIn: StandIn;
/** The folder in the fake Drive that the teacher is in, which the app may use. */
let science: string;

test.beforeEach(async ({ context, page }) => {
  google = await FakeGoogle.start();
  standIn = await throughFakeGoogle(context, google, test.info().project.use.baseURL!);
  science = google.folder('Science');
  await fakeDisk(page);
});

test.afterEach(async () => {
  expect(standIn.untrue).toEqual([]);
  await google.close();
});

const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
const NAME = 'Name the new lesson:';
const SAME_NAME = 'This folder already has a lesson of that name. Make another?';

/** The address Drive opens the app with. */
const newIn = (folderId: string): string => `./?state=${encodeURIComponent(JSON.stringify({ action: 'create', folderId, folderResourceKey: google.resourceKeys.get(folderId) ?? '', userId: '108' }))}`;
const notice = (page: Page) => page.getByRole('alert').locator('span');
const search = (page: Page): string => new URL(page.url()).search;
const lessons = (): FakeFile[] => [...google.files.values()].filter((file) => file.name.endsWith('.op'));

/** Answers the browser's own questions in order: true for OK, words for one that asks for some, and Cancel when there is no answer left. */
function questions(page: Page, ...answers: Array<boolean | string>): string[] {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    const answer = answers.shift();
    if (answer === undefined || answer === false) void dialog.dismiss();
    else void dialog.accept(answer === true ? undefined : answer);
  });
  return asked;
}

async function stored(page: Page, words: string): Promise<void> {
  await expect.poll(async () => (await storedCopies(page)).some((copy) => copy.lessonJson.includes(words))).toBe(true);
}

/** A window that had a lesson with these words, changed and not saved, and is closed. */
async function leftByAWindow(context: BrowserContext, words: string): Promise<void> {
  const page = await context.newPage();
  await page.goto('./');
  await addText(page, 200, 150, words);
  await stored(page, words);
  await page.close();
}

/** Waits until the window has a new lesson that is this file's. */
async function expectMade(page: Page, name: string): Promise<FakeFile> {
  await expect(notice(page)).toHaveText(`“${name}.op” is saved in Google Drive.`);
  await expect(lessonName(page)).toHaveText(name);
  await expect(lessonState(page)).toHaveCount(0);
  await expect(boxes(page)).toHaveCount(0);
  const [file] = google.named(`${name}.op`, science);
  expect(search(page)).toBe(`?drive_id=${file!.id}`);
  return file!;
}

test.describe('New > OpenPresent in Google Drive', () => {
  test('signs in as the account Drive names, asks the name, and opens on one blank page that is a file in that folder, where Save then saves it', async ({ page }) => {
    const asked = questions(page, 'Plants');
    await page.goto(newIn(science));
    const file = await expectMade(page, 'Plants');
    expect(asked).toEqual([NAME]);
    expect(standIn.signIns).toHaveLength(1);
    expect(standIn.signIns[0]!.searchParams.get('login_hint')).toBe('108');
    expect(standIn.windows).toEqual([]);
    const { lesson } = readLessonFile(file.revisions[0]!.bytes);
    expect([lesson.title, lesson.pages.length, lesson.pages[0]!.objects]).toEqual(['Plants', 1, []]);

    await addText(page, 200, 150, 'Chlorophyll');
    await page.keyboard.press('Meta+s');
    await expect.poll(() => file.revisions.length).toBe(2);
    await expect(lessonState(page)).toHaveCount(0);
    expect(asked).toEqual([NAME]);
    expect(lessons()).toHaveLength(1);
  });

  test('in a folder that Drive gives a key for sends the key with each request that names the folder, after the trip to Google too', async ({ page }) => {
    google.resourceKeys.set(science, '0-a_Key');
    google.file('Plants.op', new Uint8Array([1]), { parent: science });
    const asked = questions(page, 'Plants', true);
    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText('“Plants.op” is saved in Google Drive.');
    // The folder was looked in, and the file was made there.
    expect(asked).toEqual([NAME, SAME_NAME]);
    expect(google.named('Plants.op', science)).toHaveLength(2);
    expect(standIn.signIns).toHaveLength(1);
  });

  test('offers Untitled Lesson as the name, and OK takes it', async ({ page }) => {
    questions(page, true);
    await page.goto(newIn(science));
    await expectMade(page, 'Untitled Lesson');
  });

  test('is done once: neither a reload nor Back and Forward asks again or makes a second file', async ({ page }) => {
    const asked = questions(page, 'Plants');
    await page.goto('./');
    await page.goto(newIn(science));
    await expectMade(page, 'Plants');
    await page.reload();
    await expect(lessonName(page)).toHaveText('Plants');
    await page.goBack();
    await expect(sheet(page)).toBeVisible();
    await page.goForward();
    await expect(lessonName(page)).toHaveText('Plants');
    await settled(page);
    expect(asked).toEqual([NAME]);
    expect(lessons()).toHaveLength(1);
  });

  test('cancelled at the name makes nothing, and leaves the teacher with their last lesson', async ({ page, context }) => {
    await leftByAWindow(context, 'The last lesson');
    const asked = questions(page);
    await page.goto(newIn(science));
    await expect(boxes(page)).toHaveText('The last lesson');
    await expect(lessonState(page)).toHaveText('Edited');
    expect(asked).toEqual([NAME]);
    expect(search(page)).toBe('');
    expect(lessons()).toEqual([]);
    await page.reload();
    await expect(boxes(page)).toHaveText('The last lesson');
    expect(asked).toEqual([NAME]);
  });

  test('leaves the last lesson for the plain address', async ({ page, context }) => {
    await leftByAWindow(context, 'The last lesson');
    questions(page, 'Plants');
    await page.goto(newIn(science));
    await expectMade(page, 'Plants');
    const plain = await context.newPage();
    await plain.goto('./');
    await expect(boxes(plain)).toHaveText('The last lesson');
  });

  test('in a tab with changes that are not saved asks what New Lesson asks, once, after the trip to Google; with Cancel nothing is made', async ({ page }) => {
    await page.goto('./');
    await addText(page, 200, 150, 'Not saved');
    await stored(page, 'Not saved');
    const asked = questions(page, false, true, 'Plants');
    await page.goto(newIn(science));
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toContain('has changes that are not saved.');
    await expect(boxes(page)).toHaveText('Not saved');
    await settled(page);
    expect(lessons()).toEqual([]);

    await page.goto(newIn(science));
    await expectMade(page, 'Plants');
    expect(asked).toEqual([asked[0], asked[0], NAME]);
    expect(standIn.signIns).toHaveLength(1);
  });

  test('in a folder that has a lesson of the name asks before it makes another, and with Cancel makes none', async ({ page }) => {
    google.file('Newton’s "laws".op', new Uint8Array([1]), { parent: science });
    google.file("It's here.op", new Uint8Array([1]), { parent: science });
    const asked = questions(page, "It's here", false, "It's here", true);
    await page.goto(newIn(science));
    await expect.poll(() => asked).toEqual([NAME, SAME_NAME]);
    await expect.poll(() => search(page)).toBe('');
    await expect(sheet(page)).toBeVisible();
    expect(lessons()).toHaveLength(2);

    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText("“It's here.op” is saved in Google Drive.");
    expect(asked).toEqual([NAME, SAME_NAME, NAME, SAME_NAME]);
    expect(google.named("It's here.op", science)).toHaveLength(2);
  });
});

// The new lesson takes the place of one that says which Drive file it is. Were it to say so too, Save would put it over that file.
test('the app’s address with ?new, over a Drive lesson with changes that are not saved: Save asks where to keep the new lesson, and the old lesson’s file is not touched', async ({ page }) => {
  const id = google.file('Cells.op', writeLessonFile({ lesson: sampleLesson(), assets: new Map() }), { parent: science });
  await page.goto(`./?drive_id=${id}`);
  await expect(lessonName(page)).toHaveText('Cells');
  await addText(page, 200, 150, 'Not saved');
  await stored(page, 'Not saved');

  const asked = questions(page, true, 'Plants');
  standIn.choose = () => science;
  await page.goto('./?new');
  await expect(lessonName(page)).toHaveText('Untitled Lesson');
  await addText(page, 200, 150, 'Chlorophyll');
  await page.keyboard.press('Meta+s');
  await expect(notice(page)).toHaveText('“Plants.op” is saved in Google Drive, in “Science”.');
  expect(asked.slice(1)).toEqual(['Save to Google Drive as:']);
  expect(google.files.get(id)!.revisions).toHaveLength(1);
  const [made] = google.named('Plants.op', science);
  expect(readLessonFile(made!.revisions[0]!.bytes).lesson.pages[0]!.objects).toMatchObject([{ text: 'Chlorophyll' }]);
});

test.describe('a new lesson that cannot be made in Google Drive', () => {
  /** That nothing was made, and the window claims no file. */
  async function expectNothingMade(page: Page): Promise<void> {
    expect(lessons()).toEqual([]);
    expect(search(page)).toBe('');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
  }

  test('because Google signs no one in, is said not to have been, and a reload brings the last lesson back', async ({ page, context }) => {
    await leftByAWindow(context, 'The last lesson');
    const asked = questions(page);
    standIn.signInGives = { refused: 'access_denied' };
    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText('You were not signed in to Google (access_denied), so no new lesson was made in Google Drive. To try again, choose it from New in Google Drive.');
    await expectNothingMade(page);
    await page.reload();
    await expect(boxes(page)).toHaveText('The last lesson');
    expect(asked).toEqual([]);
    expect(standIn.signIns).toHaveLength(1);
  });

  test('because the sign-in has run out, is begun again once the page has been to Google; and one Drive will not take is said, with no second trip', async ({ page }) => {
    const asked = questions(page, true, 'Plants', 'Plants', 'Plants');
    await page.goto(newIn(science));
    await expectMade(page, 'Untitled Lesson');
    google.expireAccessTokens();
    await page.goto(newIn(science));
    await expectMade(page, 'Plants');
    expect(asked).toEqual([NAME, NAME, NAME]);
    expect(standIn.signIns).toHaveLength(2);
    expect(lessons()).toHaveLength(2);

    google.files.clear();
    google.expireAccessTokens();
    await page.evaluate(() => sessionStorage.clear());
    standIn.signInGives = 'dead-token';
    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText(`“Plants.op” could not be made in Google Drive: Google signed you in, but Drive would not take it. Choose File > Save to try again. ${SAVE_AS}`);
    await expectNothingMade(page);
    expect(standIn.signIns).toHaveLength(3);
  });

  test('because the folder is one Drive will not let the app use, says how it can be: Save, and the folder chosen in Google’s window', async ({ page }) => {
    const hidden = google.folder('Not the app’s to see', { visible: false });
    const asked = questions(page, 'Plants', 'Plants');
    await page.goto(newIn(hidden));
    await expect(notice(page)).toHaveText(`“Plants.op” could not be made: Google Drive will not let OpenPresent use that folder. Choose File > Save, and choose the folder in Google’s window. ${SAVE_AS}`);
    await expectNothingMade(page);

    standIn.choose = () => hidden;
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Plants.op” is saved in Google Drive, in “Not the app’s to see”.');
    expect(google.named('Plants.op', hidden)).toHaveLength(1);
    expect(asked).toEqual([NAME, 'Save to Google Drive as:']);
  });

  test('leaves the Drive lesson that was in the tab to come back when it is loaded again, said to be as it was left, and not to be another window’s', async ({ page }) => {
    const id = google.file('Cells.op', writeLessonFile({ lesson: sampleLesson(), assets: new Map() }), { parent: science });
    await page.goto(`./?drive_id=${id}`);
    await expect(lessonName(page)).toHaveText('Cells');
    await addText(page, 200, 150, 'Not saved');
    await stored(page, 'Not saved');
    questions(page, true, 'Plants');
    google.misbehave('ids', { drop: true });
    await page.goto(newIn(science));
    await expect(notice(page)).toContainText('“Plants.op” could not be made in Google Drive');
    await page.reload();
    await expect(lessonName(page)).toHaveText('Cells');
    await expect(notice(page)).toHaveText('This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.');
  });

  test('because Drive is not reached, or says no, says so, and Save then asks where to keep it', async ({ page }) => {
    const asked = questions(page, 'Plants', 'Plants');
    google.misbehave('ids', { drop: true });
    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText(`“Plants.op” could not be made in Google Drive: Google Drive could not be reached. Choose File > Save to try again. ${SAVE_AS}`);
    await expectNothingMade(page);
    standIn.choose = () => science;
    await page.keyboard.press('Meta+s');
    await expect(notice(page)).toHaveText('“Plants.op” is saved in Google Drive, in “Science”.');
    expect(asked).toHaveLength(2);
    expect(lessons()).toHaveLength(1);
  });

  test('or was, with Drive’s answer lost: Drive is asked, and the lesson is that file’s, made once', async ({ page }) => {
    questions(page, 'Plants');
    google.misbehave('upload', { lose: true });
    await page.goto(newIn(science));
    await expectMade(page, 'Plants');
    expect(lessons()).toHaveLength(1);
  });

  test('or was, with Drive’s answer lost and Drive then silent on it: says it is not known, and Save asks before it makes a second of the name', async ({ page }) => {
    const asked = questions(page, 'Plants', 'Plants', false);
    google.misbehave('upload', { lose: true });
    google.misbehave('about', { drop: true });
    await page.goto(newIn(science));
    await expect(notice(page)).toHaveText(`Google Drive did not say whether “Plants.op” was made. Look for it in the folder in Google Drive. If it is not there, choose File > Save. ${SAVE_AS}`);
    expect(search(page)).toBe('');
    standIn.choose = () => science;
    await page.keyboard.press('Meta+s');
    await expect.poll(() => asked).toEqual([NAME, 'Save to Google Drive as:', SAME_NAME]);
    await settled(page);
    expect(lessons()).toHaveLength(1);
  });

  test('in the time Drive is given, says so', async ({ page }) => {
    await page.clock.install();
    questions(page, 'Plants');
    google.misbehave('start', { hang: true });
    await page.goto(newIn(science));
    await expect.poll(() => google.count('start')).toBe(1);
    await page.clock.runFor(31_000);
    await expect(notice(page)).toHaveText(`“Plants.op” could not be made in Google Drive: Google Drive did not answer in time. Choose File > Save to try again. ${SAVE_AS}`);
    await expectNothingMade(page);
  });
});

test('Save pressed again while Drive is asked whether the folder has the name asks nothing more and makes no second file, and the teacher sees it is being saved', async ({ page }) => {
  const asked = questions(page, 'Plants', 'Plants');
  await page.goto(newIn(science));
  await expectMade(page, 'Plants');
  await page.goto('./?new');
  await expect(lessonName(page)).toHaveText('Untitled Lesson');
  await addText(page, 200, 150, 'Roots');
  asked.length = 0;
  let goOn!: () => void;
  const waiting = new Promise<void>((done) => (goOn = done));
  google.misbehave('list', { held: () => waiting });
  standIn.choose = () => google.folder('Botany');
  const before = google.count('list');
  await page.keyboard.press('Meta+s');
  await expect.poll(() => google.count('list')).toBe(before + 1);
  // Sooner than the five seconds after which the app waits no longer for Drive to say.
  await expect(notice(page)).toHaveText('Saving “Plants.op” to Google Drive…', { timeout: 2000 });
  await addText(page, 200, 300, 'Leaves');
  await page.keyboard.press('Meta+s');
  await settled(page);
  expect(asked).toEqual(['Save to Google Drive as:']);
  expect(standIn.windows).toHaveLength(1);

  goOn();
  await expect(lessonState(page)).toHaveCount(0);
  await settled(page);
  const botany = [...google.files.values()].find((file) => file.name === 'Botany')!;
  const made = google.named('Plants.op', botany.id);
  expect(made).toHaveLength(1);
  expect(readLessonFile(made[0]!.revisions.at(-1)!.bytes).lesson.pages[0]!.objects).toHaveLength(2);
});

test.describe('while the new lesson is being made in Google Drive', () => {
  /** Has the making of the file wait until it is told to go on, once Drive has been sent it. */
  function heldAtDrive(): { reached: () => Promise<void>; goOn: () => void } {
    let goOn!: () => void;
    let came!: () => void;
    const reached = new Promise<void>((done) => (came = done));
    const waiting = new Promise<void>((done) => (goOn = done));
    google.misbehave('upload', { held: () => (came(), waiting) });
    return { reached: () => reached, goOn };
  }

  test('what is typed is kept, is not called saved, and Save saves it to the one file', async ({ page }) => {
    const { reached, goOn } = heldAtDrive();
    const asked = questions(page, 'Plants');
    await page.goto(newIn(science));
    await reached();
    await expect(notice(page)).toHaveText('Making “Plants.op” in Google Drive…');
    await addText(page, 200, 150, 'Chlorophyll');
    goOn();
    await expect(notice(page)).toHaveText('“Plants.op” is saved in Google Drive as it was when it was sent. What has changed since is not saved yet.');
    await expect(lessonState(page)).toHaveText('Edited');
    await page.keyboard.press('Meta+s');
    await expect(lessonState(page)).toHaveCount(0);
    expect(lessons()).toHaveLength(1);
    expect(asked).toEqual([NAME]);
  });

  test('the page reloaded makes no second file and asks nothing, and the last lesson comes back', async ({ page, context }) => {
    await leftByAWindow(context, 'The last lesson');
    const { reached, goOn } = heldAtDrive();
    const asked = questions(page, 'Plants');
    await page.goto(newIn(science));
    await reached();
    await page.reload();
    await expect(boxes(page)).toHaveText('The last lesson');
    goOn();
    await settled(page);
    expect(asked).toEqual([NAME]);
    expect(lessons().length).toBeLessThanOrEqual(1);
  });

  test('the tab closed leaves the last lesson for the plain address', async ({ page, context }) => {
    await leftByAWindow(context, 'The last lesson');
    const { reached, goOn } = heldAtDrive();
    questions(page, 'Plants');
    await page.goto(newIn(science));
    await reached();
    await page.close();
    goOn();
    const plain = await context.newPage();
    await plain.goto('./');
    await expect(boxes(plain)).toHaveText('The last lesson');
  });

  test('Google Drive turned off: the file is said to be in Drive once it is, and the window claims none', async ({ page }) => {
    const { reached, goOn } = heldAtDrive();
    questions(page, 'Plants');
    await page.goto(newIn(science));
    await reached();
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Turn Off Google Drive' }).click();
    await expect(notice(page)).toHaveCount(0);
    goOn();
    await expect(notice(page)).toHaveText('“Plants.op” is in Google Drive, as it was when it was sent. The lesson in this window is not kept there.');
    expect(search(page)).toBe('');
    await expect(lessonName(page)).toHaveText('Untitled Lesson');
  });
});

test('Google Drive turned off after a new lesson could not be made there: that it was not is still said, with what can be done then, until the lesson is saved', async ({ page }) => {
  google.misbehave('start', { status: 403 });
  questions(page, 'Plants');
  await page.goto(newIn(science));
  await expect(notice(page)).toContainText('“Plants.op” could not be made in Google Drive:');
  await expect(notice(page)).toContainText('Choose File > Save to try again.');
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Turn Off Google Drive' }).click();
  await expect(notice(page)).not.toContainText('try again');
  await expect(notice(page)).toContainText('“Plants.op” could not be made in Google Drive:');
  await expect(notice(page)).toContainText('File > Save As keeps the lesson in this window on this Mac.');
  await setDisk(page, { saveAs: 'OnMac.op' });
  await page.keyboard.press('Meta+s');
  await expect(lessonName(page)).toHaveText('OnMac');
  await expect(notice(page)).toHaveCount(0);
});

test('while Drive is asked whether the folder has the name, the teacher sees that the lesson is being made; and no longer once they say to make no second one', async ({ page, context }) => {
  // A lesson with changes, which stays as the page is.
  await leftByAWindow(context, 'The last lesson');
  google.file('Plants.op', new Uint8Array([1]), { parent: science });
  let goOn!: () => void;
  const waiting = new Promise<void>((done) => (goOn = done));
  google.misbehave('list', { held: () => waiting });
  const asked = questions(page, 'Plants', false);
  await page.goto(newIn(science));
  await expect.poll(() => google.count('list')).toBe(1);
  // Sooner than the five seconds after which the app waits no longer for Drive to say.
  await expect(notice(page)).toHaveText('Making “Plants.op” in Google Drive…', { timeout: 2000 });
  goOn();
  await expect(boxes(page)).toHaveText('The last lesson');
  await settled(page);
  await expect(notice(page)).toHaveCount(0);
  expect(asked).toEqual([NAME, SAME_NAME]);
});

test('Google Drive turned off while Drive is asked whether the folder has the name: nothing is asked or made, and the page is the app’s own again', async ({ page, context }) => {
  await leftByAWindow(context, 'The last lesson');
  let goOn!: () => void;
  const waiting = new Promise<void>((done) => (goOn = done));
  google.misbehave('list', { held: () => waiting });
  const asked = questions(page, 'Plants');
  await page.goto(newIn(science));
  await expect.poll(() => google.count('list')).toBe(1);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Turn Off Google Drive' }).click();
  goOn();
  await expect(boxes(page)).toHaveText('The last lesson');
  expect(asked).toEqual([NAME]);
  expect(lessons()).toEqual([]);
});
