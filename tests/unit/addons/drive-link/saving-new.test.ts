import { describe, expect, it, vi } from 'vitest';
import { PickerError } from '../../../../src/addons/drive-link/choosing';
import { keepToken, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { newFileInDrive } from '../../../../src/addons/drive-link/saving-new';
import { WHILE_ON, failedWhileOn, notKnownMade } from '../../../../src/addons/drive-link/telling';
import { LESSON_BYTES, answer, driveSaying, fileKept, given } from './stand-ins';
import type { Answer, Asked, FakeGiven } from './stand-ins';

/**
 * Keeping a lesson as a new file in Drive: what the teacher is asked, what Drive is sent, and what is said of
 * how it ended. When the file is made, and whether the lesson is then kept in it, is the rule of saving's
 * (`tests/unit/saving`). The window here saves as the session does, as far as the add-on sees it.
 */

const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
const NOT_KEPT = '“Plants.op” is in Google Drive, in “Science”, as it was when it was sent. The lesson in this window is not kept there.';
/** Drive's answer when it is asked for an ID to make a file with. */
const ids = (): Answer => answer(200, { ids: ['file-7'] });
/** Drive's answers to the making of a file: an ID for it, where to send it, and the file as it then is. */
const made = (): Answer[] => [
  ids(),
  answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }),
  answer(200, { id: 'file-7', name: 'Plants.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1' }),
];

interface Window {
  all: FakeGiven;
  /** What Drive was asked to do. Its being asked whether the folder has a file of the name is apart, in `looked`. */
  asked: Asked[];
  looked: Asked[];
  /** Saves the lesson as new, and resolves when that has ended. */
  save: () => Promise<void>;
  /** Has something happen as Drive is asked for the nth time, so that it is so when that answer comes. */
  at(nth: number, happens: (all: FakeGiven) => void): void;
}

/** A window signed in, whose lesson is kept nowhere, with a teacher who types “Plants” and chooses the folder Science. */
function signedIn(...answers: (Answer | Error)[]): Window {
  return signedInTo(async () => answer(200, { files: [] }), ...answers);
}

/** The same, whose Drive answers so when it is asked whether the folder has a file of the name. */
function signedInTo(looking: (all: FakeGiven) => Promise<Answer>, ...answers: (Answer | Error)[]): Window {
  const drive = driveSaying(...answers);
  const looked: Asked[] = [];
  const when = new Map<number, (all: FakeGiven) => void>();
  const all: FakeGiven = given((url, init) => {
    if (new URL(url).searchParams.has('q')) {
      looked.push({ url, ...init });
      return looking(all);
    }
    when.get(drive.asked.length + 1)?.(all);
    return drive.fetch(url, init);
  });
  keepToken(all.tab, 'a-token', 3600);
  all.tab.answers.push('Plants');
  all.choosing.chooseFolder = async () => ({ id: 'folder-1', name: 'Science' });
  all.session.offerToKeepNew(newFileInDrive(all, new LessonInDrive(all)));
  const save = (): Promise<void> => {
    all.session.saveNew();
    return all.session.saving;
  };
  return { all, asked: drive.asked, looked, save, at: (nth, happens) => void when.set(nth, happens) };
}

describe('a lesson saved as a new file in Drive', () => {
  it('whose folder could not be asked for, as when Google’s window cannot be fetched, is told as a save that failed, and with the add-on turned off meanwhile nothing is said', async () => {
    const { all, asked, save } = signedIn();
    all.choosing.chooseFolder = async () => Promise.reject(new PickerError('Google’s window for choosing in Drive could not be fetched.', { advice: 'Check the network, and try again.' }));
    await save();
    expect(asked).toEqual([]);
    // As a save that failed, which a save that then works takes away: not as words of the add-on's own, which would stay.
    expect(all.session.notices).toEqual(['Google’s window for choosing in Drive could not be fetched. Check the network, and try again.']);
    // To try again is of use only while the add-on is on: off, Save asks for a file on this Mac.
    expect(all.session.noticesBy).toEqual([WHILE_ON]);

    all.tab.answers.push('Plants');
    all.choosing.chooseFolder = async () => {
      all.off = true;
      throw new PickerError('Google’s window for choosing in Drive could not be fetched.', { advice: 'Check the network, and try again.' });
    };
    await save();
    expect(all.session.notices).toHaveLength(1);
  });

  it('and not, is still said not to be with the add-on turned off, with only what can be done then', () => {
    const on = { stopped: () => false };
    const all = [failedWhileOn(on, 'It was not saved.', 'Choose File > Save to Google Drive….'), notKnownMade(on, 'Plants.op', 'Science', 'Save.')];
    expect(all.map((each) => [each.by, each.onceGone])).toEqual([[WHILE_ON, SAVE_AS], [WHILE_ON, SAVE_AS]]);
    // What happened is told apart from what to do about it: it is what stays.
    for (const { message } of all) expect(message).not.toMatch(/File >|try again/);
  });

  it('is made in the folder chosen, under the name typed, and is that file’s from then on', async () => {
    const { all, asked, save } = signedIn(...made());
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
    expect(asked.map((each) => each.method)).toEqual([undefined, 'POST', 'PUT']);
    expect(JSON.parse(new TextDecoder().decode(asked[1]!.body))).toEqual({ id: 'file-7', name: 'Plants.op', parents: ['folder-1'] });
    expect(asked[2]!.body).toBe(LESSON_BYTES);
    expect(all.session.done).toEqual(['kept']);
    expect(all.session.elsewhere!.name).toBe('Plants.op');
    expect(fileKept(all)).toMatchObject({ id: 'file-7', revision: 'rev-1' });
    expect(all.tab.at.search).toBe('?drive_id=file-7');
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', '“Plants.op” is saved in Google Drive, in “Science”.']);
    // That it is saved there is so while the lesson is kept in the new file, and saved in it.
    expect(all.session.noticesAbout).toEqual([null, { kept: all.session.elsewhere }]);
  });

  it('changed while it was sent, is said to be saved as it was when Save was pressed, and not as it is', async () => {
    const { all, save } = signedIn(...made());
    all.session.changedSince = true;
    await save();
    expect(all.session.notices.at(-1)).toBe('“Plants.op” is saved in Google Drive, in “Science”, as it was when it was sent. What has changed since is not saved yet.');
    // The next save to the new file makes that untrue. That the save is on its way is replaced by how it ended, and is no save's to take away.
    expect(all.session.noticesAbout).toEqual([null, { changedSince: all.session.elsewhere }]);
  });

  it('is not made if the teacher closes the question of what to call it, or chooses no folder', async () => {
    const unnamed = signedIn();
    unnamed.all.tab.answers.length = 0;
    await unnamed.save();
    const nowhere = signedIn();
    nowhere.all.choosing.chooseFolder = async () => null;
    await nowhere.save();
    for (const { all, asked } of [unnamed, nowhere]) {
      expect(asked).toEqual([]);
      expect(all.session.notices).toEqual([]);
      expect(all.session.elsewhere).toBeNull();
    }
  });

  it('with no sign-in goes to Google, to be saved when the page is back', async () => {
    const { all, save } = signedIn();
    all.tab.holds.clear();
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(all.tab.left).toHaveLength(1);
    expect(takeThen(all.tab)).toBe('save');
  });

  it('whose token Drive will not take goes to Google, to be saved when the page is back, and the save that was under way never ends', async () => {
    const { all, save } = signedIn(ids(), answer(401));
    let ended = false;
    void save().then(() => (ended = true));
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));
    expect(keptToken(all.tab)).toBeNull();
    expect(takeThen(all.tab)).toBe('save');
    expect(all.session.elsewhere).toBeNull();
    await new Promise((soon) => setTimeout(soon, 0));
    // The page has gone: nothing is said of a save that failed.
    expect(ended).toBe(false);
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…']);
  });

  it('whose token Drive will not take, in a browser that cannot hold the lesson while the page goes to Google, has failed, and the teacher is told', async () => {
    const { all, save } = signedIn(ids(), answer(401));
    all.canHold = false;
    await save();
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: Drive would not take the sign-in. ${SAVE_AS}`);
  });

  it('that Drive will not make is kept nowhere still, and the teacher is told why in Drive’s words', async () => {
    const { all, save } = signedIn(ids(), answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    await save();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.done).toEqual([]);
    expect(fileKept(all)).toBeNull();
  });

  it('whose folder Drive no longer has is kept nowhere still, and the teacher is told', async () => {
    const { all, save } = signedIn(ids(), answer(404));
    await save();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: Drive has no such folder for you now. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
  });

  it('whose making was not answered, but was done, is that file’s: Drive is asked by the ID, and it is not made again', async () => {
    const [id, where, file] = made();
    const { all, asked, save } = signedIn(id!, where!, new Error('the answer was lost'), file!);
    await save();
    expect(asked.at(-1)!.url).toContain('/files/file-7?');
    expect(asked.filter((each) => each.method === 'POST')).toHaveLength(1);
    expect(all.session.done).toEqual(['kept']);
    expect(fileKept(all)).toMatchObject({ id: 'file-7', revision: 'rev-1' });
    expect(all.session.notices.at(-1)).toBe('“Plants.op” is saved in Google Drive, in “Science”.');
  });

  it('whose making was not answered, and Drive will not say, is said to be not known, and is kept nowhere; with the add-on off, only what can be done then is said', async () => {
    for (const off of [false, true]) {
      const { all, save, at } = signedIn(...made().slice(0, 2), new Error('the answer was lost'), new Error('offline'));
      at(3, () => (all.off = off));
      await save();
      const toDo = off ? SAVE_AS : `If it is not there, choose File > Save to Google Drive… again. ${SAVE_AS}`;
      expect(all.session.notices.at(-1)).toBe(`Google Drive did not say whether “Plants.op” was made. Look for it in “Science” in Google Drive. ${toDo}`);
      expect(all.session.noticesBy.at(-1)).toEqual(off ? null : WHILE_ON);
      expect(all.session.elsewhere).toBeNull();
    }
  });

  it('that could not be made is told without what the teacher can do, once another lesson is in the window', async () => {
    const { all, save, at } = signedIn(ids(), answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    at(2, () => (all.session.movedOn = true));
    await save();
    expect(all.session.notices.at(-1)).toBe('“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded.');
  });
});

describe('a lesson saved as a new file in a folder that has one of that name', () => {
  const SAVING = 'Saving “Plants.op” to Google Drive…';
  const NOT_SAVED = `“Plants.op” was not saved to Google Drive. ${SAVE_AS}`;
  const SAME_NAME = 'This folder already has a lesson of that name. Make another?';
  const one = async (): Promise<Answer> => answer(200, { files: [{ id: 'file-3' }] });

  it('is asked about, and made if the teacher says so', async () => {
    const { all, asked, looked, save } = signedInTo(one, ...made());
    all.tab.answers.push(true);
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:', SAME_NAME]);
    expect(looked.map((each) => new URL(each.url).searchParams.get('q'))).toEqual(["'folder-1' in parents and name = 'Plants.op' and trashed = false"]);
    expect(asked).toHaveLength(3);
    expect(all.session.elsewhere!.name).toBe('Plants.op');
  });

  // The place is known by then, so the rule of saving has other presses of Save waiting on it, and each is owed a word.
  it('and is not made if the teacher does not, which is told as a save that failed', async () => {
    const { all, asked, save } = signedInTo(one);
    all.tab.answers.push(false);
    await save();
    expect(asked).toEqual([]);
    expect([all.session.notices, all.session.elsewhere, all.session.done]).toEqual([[SAVING, NOT_SAVED], null, []]);
  });

  it('is said to be on its way from before Drive is asked, which can take a while', async () => {
    const said: string[][] = [];
    const { save } = signedInTo(async (given) => (said.push([...given.session.notices]), answer(200, { files: [] })), ...made());
    await save();
    expect(said).toEqual([[SAVING]]);
  });

  it('is not asked about when Drive cannot say, or has not in five seconds: the lesson is saved', async () => {
    const refused = signedInTo(async () => answer(404), ...made());
    await refused.save();
    vi.useFakeTimers();
    const silent = signedInTo(() => new Promise(() => {}), ...made());
    const saving = silent.save();
    await vi.advanceTimersByTimeAsync(5000);
    await saving;
    vi.useRealTimers();
    for (const { all } of [refused, silent]) {
      expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
      expect(all.session.elsewhere!.name).toBe('Plants.op');
    }
  });

  it('is asked nothing about, nor made, once the add-on has been turned off, and is said not to be saved', async () => {
    const { all, asked, save } = signedInTo(async (given) => ((given.off = true), one()), ...made());
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
    expect([asked, all.session.notices]).toEqual([[], [SAVING, NOT_SAVED]]);
    // It is so with the add-on off, and so is not said to be so only while it is on.
    expect(all.session.noticesBy).toEqual([WHILE_ON, null]);
  });
});

describe('a new file made in Drive for a lesson that is not then kept in it', () => {
  // Another lesson is in the window by then, or the teacher has since saved this one somewhere else: which, the rule of saving says.
  it('is not given the lesson, nor is its link put in the address, and the teacher is told the file was made', async () => {
    const { all, asked, save, at } = signedIn(...made());
    at(3, () => (all.session.movedOn = true));
    await save();
    expect(asked).toHaveLength(3);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.done).toEqual([]);
    expect(all.tab.at.search).toBe('');
    // The teacher is told that the file was made, and is not left with a notice that it is still being saved.
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', NOT_KEPT]);
    // Which is so while the lesson is not kept in the file that was made.
    expect(all.session.noticesAbout).toMatchObject([null, { notKept: { name: 'Plants.op' } }]);
  });
});

describe('the add-on turned off while a lesson is saved as a new file', () => {
  it('while the teacher chooses a folder, asks Drive for nothing', async () => {
    const { all, asked, save } = signedIn(...made());
    all.choosing.chooseFolder = async () => {
      all.off = true;
      return { id: 'folder-1', name: 'Science' };
    };
    await save();
    expect(asked).toEqual([]);
    expect(all.session.done).toEqual([]);
    expect(all.session.notices).toEqual([]);
  });

  it('while Drive makes the file, does not make the window’s lesson that file’s, and says the file was made', async () => {
    const { all, save, at } = signedIn(...made());
    at(3, () => (all.off = true));
    await save();
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.done).toEqual([]);
    expect(fileKept(all)).toBeNull();
    expect(all.tab.at.search).toBe('');
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', NOT_KEPT]);
    // It is so with the add-on off, and stays: it is said for as long as the lesson is not kept in that file.
    expect([all.session.noticesBy.at(-1), all.session.noticesAbout.at(-1)]).toMatchObject([null, { notKept: { name: 'Plants.op' } }]);
  });

  it('as Drive turns the token down, keeps the token, sends the page nowhere, and says the save failed', async () => {
    const { all, save, at } = signedIn(ids(), answer(401));
    at(2, () => (all.off = true));
    await save();
    expect(keptToken(all.tab)).toBe('a-token');
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: Drive would not take the sign-in. ${SAVE_AS}`);
  });
});
