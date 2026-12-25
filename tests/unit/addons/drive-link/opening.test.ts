import { describe, expect, it } from 'vitest';
import { writeLessonFile } from '../../../../src/format';
import { keepAccount, keepOpen, keepToken, keptAccount, keptOpen, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { Opening } from '../../../../src/addons/drive-link/opening';
import { blankLesson } from '../../../../src/model';
import { answer, driveSaying, given } from './stand-ins';
import type { Answer, Asked, FakeGiven } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true };
/** What Drive says the file is, at a revision. */
const inDrive = (revision: string, id = 'file-1'): Answer => answer(200, { id, name: 'Cells.op', mimeType: 'application/octet-stream', headRevisionId: revision });
/** What is in the file. */
const itsBytes = (): Answer => answer(200, writeLessonFile(blankLesson()));
const NOT_FOUND =
  'Google Drive has no file for this link that you can open. It may not be shared with you. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';
const OPENING = 'Opening the lesson from Google Drive…';

interface Window {
  all: FakeGiven;
  opening: Opening;
  asked: Asked[];
  /** Turns the add-on off as Drive is asked for the nth time, so that it is off when that answer comes. */
  offAt(nth: number): void;
}

/** A window signed in, with the add-on on, a lesson with no changes in it, and a Drive that gives these answers. */
function signedIn(...answers: (Answer | Error)[]): Window {
  const drive = driveSaying(...answers);
  let offAt = 0;
  const all = given((url, init) => {
    if (drive.asked.length + 1 === offAt) all.off = true;
    return drive.fetch(url, init);
  });
  all.session.isDirty = false;
  keepToken(all.tab, 'a-token', 3600);
  const lesson = new LessonInDrive(all);
  return { all, opening: new Opening(all, lesson), asked: drive.asked, offAt: (nth) => void (offAt = nth) };
}

/** Where the page was sent to sign in: what it asked Google for. */
const sentFor = (all: FakeGiven, nth = 0): URLSearchParams => new URL(all.tab.left[nth]!).searchParams;

describe('a lesson opened from Drive', () => {
  it('is fetched and opened in the window as the Drive file’s, with its link in the address', async () => {
    const { all, opening, asked } = signedIn(inDrive('rev-1'), itsBytes());
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual(['opened']);
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(all.tab.at.search).toBe('?drive_id=file-1');
    expect(all.session.notices).toEqual([OPENING]);
    expect(asked.map((each) => each.headers.Authorization)).toEqual(['Bearer a-token', 'Bearer a-token']);
  });

  it('by the link of a page with no sign-in, sends the page to Google for that file', () => {
    const { all, opening, asked } = signedIn();
    all.tab.holds.clear();
    opening.start('file-1');
    expect(JSON.parse(sentFor(all).get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
    expect(asked).toEqual([]);
  });

  it('that is not a lesson by its name is not fetched', async () => {
    const { all, opening, asked } = signedIn(answer(200, { id: 'file-1', name: 'Budget.xlsx', mimeType: 'application/octet-stream' }));
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.notices.at(-1)).toBe('“Budget.xlsx” is not an OpenPresent lesson.');
    expect(asked).toHaveLength(1);
  });
});

describe('a token Drive will not take, as a lesson is opened', () => {
  it('is dropped, and the page goes to Google for the lesson', async () => {
    const { all, opening } = signedIn(answer(401));
    await opening.fromDrive('file-1', 'a-token', false);
    expect(keptToken(all.tab)).toBeNull();
    expect(JSON.parse(sentFor(all).get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
  });

  it('is dropped, and the page stays with a notice, when it has only just come from Google', async () => {
    const { all, opening } = signedIn(answer(401));
    await opening.fromDrive('file-1', 'a-token', true);
    expect(keptToken(all.tab)).toBeNull();
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices.at(-1)).toBe('Google signed you in, but Drive would not take it. Try opening the lesson again.');
  });
});

describe('the add-on turned off while Drive is answering', () => {
  it('as Drive says what the file is, opens nothing and asks Drive no more', async () => {
    const { all, opening, asked, offAt } = signedIn(inDrive('rev-1'), itsBytes());
    offAt(1);
    await opening.fromDrive('file-1', 'a-token', false);
    expect(asked).toHaveLength(1);
    expect(all.session.done).toEqual([]);
    expect(all.session.notices).toEqual([OPENING]);
  });

  it('as Drive turns the token down, keeps the token and sends the page nowhere', async () => {
    const { all, opening, offAt } = signedIn(answer(401));
    offAt(1);
    await opening.fromDrive('file-1', 'a-token', false);
    expect(keptToken(all.tab)).toBe('a-token');
    expect(all.tab.left).toEqual([]);
  });

  it('as Drive gives what is in the file, does not open it', async () => {
    const { all, opening, offAt } = signedIn(inDrive('rev-1'), itsBytes());
    offAt(2);
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual([]);
    expect(all.session.elsewhere).toBeNull();
    expect(keptOpen(all.tab)).toBeNull();
    expect(all.tab.at.search).toBe('');
  });

  it('while the teacher chooses in Google’s window, says nothing more and offers nothing', async () => {
    const { all, opening } = signedIn(answer(404));
    all.choosing.chooseLesson = async () => {
      all.off = true;
      return null;
    };
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.notices).toEqual([OPENING, 'To open this lesson, choose it in the window from Google Drive.']);
    expect(all.items).toEqual([]);
  });

  it('after a lesson is chosen from the File menu, asks Drive nothing', async () => {
    const { all, opening, asked } = signedIn(inDrive('rev-1'), itsBytes());
    all.choosing.chooseLesson = async () => {
      all.off = true;
      return { id: 'file-1', name: 'Cells.op' };
    };
    await opening.chosen();
    expect(asked).toEqual([]);
    expect(all.session.notices).toEqual([]);
  });
});

describe('a window that already has the lesson, with changes Drive has not, as after a reload', () => {
  /** A window whose tab kept the lesson of file-1 as it was opened, with the lesson back in it, changed. */
  function reloaded(...answers: (Answer | Error)[]): Window {
    const window = signedIn(...answers);
    keepOpen(window.all.tab, { file: FILE });
    window.all.session.isDirty = true;
    return window;
  }

  it('is taken for the Drive file’s as it was opened, without fetching it, so that someone else’s saving since is asked about', async () => {
    const { all, opening, asked } = reloaded(inDrive('rev-5'));
    await opening.fromDrive('file-1', 'a-token', false);
    expect(asked).toHaveLength(1);
    expect(all.session.done).toEqual([]);
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(all.tab.questions).toEqual([]);
    expect(all.tab.at.search).toBe('?drive_id=file-1');
  });

  it('is taken back as the page starts, from what the tab kept, with nothing asked of Drive and no sign-in needed', () => {
    const { all, opening, asked } = reloaded();
    all.tab.holds.delete('open-present:drive-link:token');
    expect(opening.takeBack()).toBe(true);
    expect(asked).toEqual([]);
    expect(all.tab.left).toEqual([]);
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(all.tab.at.search).toBe('?drive_id=file-1');
    expect(all.session.notices).toEqual([]);
  });

  it('taken back, is saved to that file by Save, which asks Drive then whether the file has changed', async () => {
    const { all, opening, asked } = reloaded(inDrive('rev-5'));
    opening.takeBack();
    const saving = all.session.elsewhere!.save(new Uint8Array([1])).catch((error: Error) => error.message);
    expect(await saving).toBe('“Cells.op” was not saved. File > Save As keeps the lesson in this window on this Mac.');
    expect(all.tab.questions).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    expect(asked).toHaveLength(1);
  });

  it('is not taken back when the tab kept no file, when the lesson has no changes, or when it is kept in a file on this Mac', () => {
    const none = signedIn();
    none.all.session.isDirty = true;
    expect(none.opening.takeBack()).toBe(false);

    const clean = reloaded();
    clean.all.session.isDirty = false;
    expect(clean.opening.takeBack()).toBe(false);

    const onThisMac = reloaded();
    onThisMac.all.session.file = {};
    expect(onThisMac.opening.takeBack()).toBe(false);
    for (const { all } of [none, clean, onThisMac]) expect(all.session.elsewhere).toBeNull();
  });

  // Each of these alone keeps another lesson from being saved over a Drive file with no question asked.
  it('is not taken for the file’s when the file being opened is another: the teacher is asked before the changes are lost', async () => {
    const { all, opening, asked } = reloaded(inDrive('rev-1', 'file-2'), itsBytes());
    await opening.fromDrive('file-2', 'a-token', false);
    expect(asked).toHaveLength(2);
    expect(all.tab.questions).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.notices.at(-1)).toBe('“Cells.op” was not opened. Choose File > Open Linked Lesson when you are ready.');
  });

  it('is not taken for the file’s when the lesson in the window is kept in a file on this Mac', async () => {
    const { all, opening, asked } = reloaded(inDrive('rev-1'), itsBytes());
    const onThisMac = {};
    all.session.file = onThisMac;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(asked).toHaveLength(2);
    expect(all.tab.questions).toHaveLength(1);
    expect(all.session.file).toBe(onThisMac);
    expect(all.session.elsewhere).toBeNull();
  });

  it('with no changes is opened afresh from Drive, as Drive has it now', async () => {
    const { all, opening } = reloaded(inDrive('rev-5'), itsBytes());
    all.session.isDirty = false;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual(['opened']);
    expect(keptOpen(all.tab)!.file.revision).toBe('rev-5');
  });
});

describe('a lesson opened over one with changes that are not saved', () => {
  it('asks first, and opened on OK is the Drive file’s', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes());
    all.session.isDirty = true;
    all.tab.answers.push(true);
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.tab.questions).toHaveLength(1);
    expect(all.session.done).toEqual(['opened']);
  });

  it('counts words still being typed as a change: they are taken in before it is asked whether there are any', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes());
    all.session.typing = true;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual(['typed']);
    expect(all.tab.questions).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
  });

  const labels = (all: FakeGiven): string[] => all.items.map((item) => item.label);

  it('left waiting on Cancel, is opened from the File menu when the teacher is ready', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes(), inDrive('rev-1'), itsBytes());
    all.session.isDirty = true;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(labels(all)).toEqual(['Open Linked Lesson']);

    all.tab.answers.push(true);
    await all.items[0]!.run();
    await expect.poll(() => all.session.done).toEqual(['opened']);
  });

  it('left waiting, and kept waiting when asked again, has one item in the File menu and no more', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes(), inDrive('rev-1'), itsBytes());
    all.session.isDirty = true;
    await opening.fromDrive('file-1', 'a-token', false);
    await all.items[0]!.run();
    await expect.poll(() => all.tab.questions).toHaveLength(2);
    await expect.poll(() => labels(all)).toEqual(['Open Linked Lesson']);
  });

  it('waits no longer once the add-on is told the window’s lesson is a Drive file’s: the item goes, and can come again', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes(), inDrive('rev-1'), itsBytes());
    all.session.isDirty = true;
    await opening.fromDrive('file-1', 'a-token', false);
    opening.stopWaiting();
    expect(labels(all)).toEqual([]);
    opening.stopWaiting();

    await opening.fromDrive('file-1', 'a-token', false);
    expect(labels(all)).toEqual(['Open Linked Lesson']);
  });
});

describe('a lesson Drive has none of for this sign-in', () => {
  /** A window that opened by Open with, as the account Drive named, and was told there is no such file. */
  async function notFound(): Promise<Window> {
    const window = signedIn(answer(404));
    keepAccount(window.all.tab, '108');
    await window.opening.fromDrive('file-1', 'a-token', false);
    return window;
  }

  it('is offered in Google’s window alone, and with nothing chosen the teacher is told, and offered to sign in again', async () => {
    const { all } = await notFound();
    expect(all.session.notices.at(-1)).toBe(NOT_FOUND);
    expect(all.items.map((item) => item.label)).toEqual(['Sign In to Google Again']);
  });

  it('signing in again drops the token and the account Drive named, and has Google ask which account', async () => {
    const { all } = await notFound();
    await all.items[0]!.run();
    expect(keptToken(all.tab)).toBeNull();
    // Kept, it would be named to Google at the next sign-in, which would sign in the account that cannot see the file.
    expect(keptAccount(all.tab)).toBeUndefined();
    expect(sentFor(all).get('prompt')).toBe('select_account');
    expect(sentFor(all).get('login_hint')).toBeNull();
    expect(JSON.parse(sentFor(all).get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
  });

  it('signing in again asks first, when the lesson has changes the browser cannot hold, and stays on Cancel', async () => {
    const { all } = await notFound();
    all.session.isDirty = true;
    all.canHold = false;
    await all.items[0]!.run();
    expect(all.tab.questions).toEqual(['“Cells” has changes that are not saved, and will be lost.\n\nSign in again?']);
    expect(all.tab.left).toEqual([]);
    expect(keptToken(all.tab)).toBe('a-token');
    expect(keptAccount(all.tab)).toBe('108');
  });
});

describe('File > Open from Google Drive', () => {
  it('opens the lesson the teacher chooses in Google’s window', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes());
    all.choosing.chooseLesson = async () => ({ id: 'file-1', name: 'Cells.op' });
    await opening.chosen();
    expect(all.session.done).toEqual(['opened']);
  });

  it('with no sign-in goes to Google, to show the window when the page is back', async () => {
    const { all, opening } = signedIn();
    all.tab.holds.clear();
    await opening.chosen();
    expect(all.tab.left).toHaveLength(1);
    expect(takeThen(all.tab)).toBe('open');
  });
});
