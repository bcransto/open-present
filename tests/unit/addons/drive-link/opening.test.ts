import { describe, expect, it, vi } from 'vitest';
import { writeLessonFile } from '../../../../src/format';
import { PickerError } from '../../../../src/addons/drive-link/choosing';
import { keepAccount, keepToken, keptAccount, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { Opening } from '../../../../src/addons/drive-link/opening';
import { blankLesson } from '../../../../src/model';
import { answer, driveSaying, fileKept, given } from './stand-ins';
import type { Answer, Asked, FakeGiven } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true, trashed: false, sha256: null };
/** What Drive says the file is, at a revision. */
const inDrive = (revision: string, id = 'file-1'): Answer => answer(200, { id, name: 'Cells.op', mimeType: 'application/octet-stream', headRevisionId: revision });
/** What is in the file. */
const itsBytes = (): Answer => answer(200, writeLessonFile(blankLesson()));
const NOT_FOUND =
  'Google Drive has no file for this link that you can open. It may not be shared with you. If you signed in with an account other than your school one, choose File > Sign In to Google Again.';
const OPENING = 'Opening the lesson from Google Drive…';

interface Window {
  all: FakeGiven;
  lesson: LessonInDrive;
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
  return { all, lesson, opening: new Opening(all, lesson), asked: drive.asked, offAt: (nth) => void (offAt = nth) };
}

/** Where the page was sent to sign in: what it asked Google for. */
const sentFor = (all: FakeGiven, nth = 0): URLSearchParams => new URL(all.tab.left[nth]!).searchParams;

describe('a lesson opened from Drive', () => {
  it('is fetched and opened in the window as the Drive file’s, with its link in the address', async () => {
    const { all, opening, asked } = signedIn(inDrive('rev-1'), itsBytes());
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual(['opened']);
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(fileKept(all)).toEqual(FILE);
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

  it('that is in Drive’s trash is not fetched: the teacher is told where it is', async () => {
    const { all, opening, asked } = signedIn(answer(200, { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', trashed: true }));
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.notices.at(-1)).toBe('“Cells.op” is in the trash in Google Drive. Restore it in Drive to open it here.');
    expect(asked).toHaveLength(1);
    expect(all.session.done).toEqual([]);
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

describe('a page that must go to Google to open a lesson, with a lesson in the window that has changes', () => {
  it('stores the lesson in the browser first, by a link with no sign-in', async () => {
    const { all, opening } = signedIn();
    all.tab.holds.clear();
    all.session.isDirty = true;
    opening.start('file-1');
    await expect.poll(() => all.tab.left).toHaveLength(1);
    expect(all.held).toBe(1);
  });

  it('stores it first when Drive turns the token down', async () => {
    const { all, opening } = signedIn(answer(401));
    all.session.isDirty = true;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.held).toBe(1);
    expect(all.tab.left).toHaveLength(1);
    expect(keptToken(all.tab)).toBeNull();
  });

  it('stays, and says why, when the browser cannot hold the lesson', async () => {
    const { all, opening } = signedIn(answer(401));
    all.session.isDirty = true;
    all.canHold = false;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices.at(-1)).toBe('You need to sign in to Google, and this browser cannot hold “Cells” while you do. File > Save As keeps the lesson in this window on this Mac.');

    all.tab.holds.clear();
    opening.start('file-1');
    await expect.poll(() => all.session.notices).toHaveLength(3);
    expect(all.tab.left).toEqual([]);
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
    expect(fileKept(all)).toBeNull();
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

  it('while Google’s window is fetched, says nothing of its not coming', async () => {
    const { all, opening } = signedIn();
    all.choosing.chooseLesson = async () => {
      all.off = true;
      throw new PickerError('Google’s window for choosing in Drive could not be fetched.', { advice: 'Check the network, and try again.' });
    };
    await opening.chosen();
    expect(all.session.notices).toEqual([]);
  });
});

describe('a window that has a Drive file’s lesson, with changes Drive has not', () => {
  /** A window with the lesson of file-1 in it, as it was opened, changed. */
  function changed(...answers: (Answer | Error)[]): Window {
    const window = signedIn(...answers);
    window.all.session.keepElsewhere(window.lesson.keptIn(FILE));
    window.all.session.isDirty = true;
    return window;
  }

  it('is not fetched over them when that same file is opened again: the lesson stays as it is, and the file’s as it was opened', async () => {
    const { all, opening, asked } = changed(inDrive('rev-5'));
    await opening.fromDrive('file-1', 'a-token', false);
    expect(asked).toHaveLength(1);
    expect(all.session.done).toEqual([]);
    expect(fileKept(all)).toEqual(FILE);
    expect(all.tab.questions).toEqual([]);
  });

  it('stays that file’s when another file is opened and the teacher keeps the changes, and is never taken for the other', async () => {
    const { all, opening, asked } = changed(inDrive('rev-1', 'file-2'), itsBytes());
    await opening.fromDrive('file-2', 'a-token', false);
    expect(asked).toHaveLength(2);
    expect(all.tab.questions).toEqual(['“Cells” has changes that are not saved.\n\nDiscard them, and open “Cells.op”?']);
    expect(fileKept(all)).toEqual(FILE);
    expect(all.session.notices.at(-1)).toBe('“Cells.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
    // The address is the link of the lesson that is in the window.
    expect(all.tab.at.search).toBe('?drive_id=file-1');
  });

  it('with no changes is opened afresh from Drive, as Drive has it now', async () => {
    const { all, opening } = changed(inDrive('rev-5'), itsBytes());
    all.session.isDirty = false;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.session.done).toEqual(['opened']);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-5' });
  });
});

describe('a lesson with changes that is no Drive file’s, when a Drive file is opened', () => {
  // Whatever the address names: a lesson that does not say it is the file's is asked about, and is never taken for it.
  it('kept nowhere, is asked about, and on Cancel is still kept nowhere', async () => {
    const { all, opening, asked } = signedIn(inDrive('rev-1'), itsBytes());
    all.session.isDirty = true;
    all.tab.at.search = '?drive_id=file-1';
    await opening.fromDrive('file-1', 'a-token', false);
    expect(asked).toHaveLength(2);
    expect(all.tab.questions).toHaveLength(1);
    expect(all.session.elsewhere).toBeNull();
    expect(fileKept(all)).toBeNull();
    // The teacher is told what Save will do with it, and the address asks for the other lesson no longer, so a reload does not ask again.
    expect(all.session.notices.at(-1)).toBe('“Cells.op” was not opened. The lesson in this window is kept nowhere yet: Save will keep it as a new file. To open it, choose File > Open Linked Lesson, or open its link again.');
    // Which is so while the lesson is kept nowhere.
    expect(all.session.noticesAbout.at(-1)).toEqual({ kept: null });
    expect(all.tab.at.search).toBe('');
  });

  it('kept in a file on this Mac, is asked about, and on Cancel is still kept there', async () => {
    const { all, opening } = signedIn(inDrive('rev-1'), itsBytes());
    const onThisMac = {};
    all.session.isDirty = true;
    all.session.file = onThisMac;
    await opening.fromDrive('file-1', 'a-token', false);
    expect(all.tab.questions).toHaveLength(1);
    expect(all.session.file).toBe(onThisMac);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.notices.at(-1)).toBe('“Cells.op” was not opened. To open it, choose File > Open Linked Lesson, or open its link again.');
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

  it('signing in again asks first, when the browser has not stored a lesson with changes after five seconds, and does not wait for ever', async () => {
    vi.useFakeTimers();
    try {
      const { all } = await notFound();
      all.session.isDirty = true;
      all.keepLesson = () => new Promise(() => {});
      const chosen = all.items[0]!.run();
      await vi.advanceTimersByTimeAsync(5000);
      await chosen;
      expect(all.tab.questions).toEqual(['“Cells” has changes that are not saved, and will be lost.\n\nSign in again?']);
      expect(all.tab.left).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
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
