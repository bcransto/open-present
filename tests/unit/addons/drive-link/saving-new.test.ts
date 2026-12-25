import { describe, expect, it, vi } from 'vitest';
import { keepToken, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { SavingNew } from '../../../../src/addons/drive-link/saving-new';
import { LESSON_BYTES, answer, driveSaying, fileKept, given } from './stand-ins';
import type { Answer, Asked, FakeGiven } from './stand-ins';

const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
/** Drive's answers to the making of a file: where to send it, and the file as it then is. */
const made = (): Answer[] => [
  answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }),
  answer(200, { id: 'file-7', name: 'Plants.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1' }),
];

interface Window {
  all: FakeGiven;
  asked: Asked[];
  save: () => Promise<void>;
  /** Turns the add-on off as Drive is asked for the nth time, so that it is off when that answer comes. */
  offAt(nth: number): void;
}

/** A window signed in, whose lesson is kept nowhere, with a teacher who types “Plants” and chooses the folder Science. */
function signedIn(...answers: (Answer | Error)[]): Window {
  const drive = driveSaying(...answers);
  let offAt = 0;
  const all = given((url, init) => {
    if (drive.asked.length + 1 === offAt) all.off = true;
    return drive.fetch(url, init);
  });
  keepToken(all.tab, 'a-token', 3600);
  all.tab.answers.push('Plants');
  all.choosing.chooseFolder = async () => ({ id: 'folder-1', name: 'Science' });
  const lesson = new LessonInDrive(all);
  return { all, asked: drive.asked, save: new SavingNew(all, lesson).save, offAt: (nth) => void (offAt = nth) };
}

describe('a lesson saved as a new file in Drive', () => {
  it('is made in the folder chosen, under the name typed, and is that file’s from then on', async () => {
    const { all, asked, save } = signedIn(...made());
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
    expect(asked.map((each) => each.method)).toEqual(['POST', 'PUT']);
    expect(JSON.parse(new TextDecoder().decode(asked[0]!.body))).toEqual({ name: 'Plants.op', parents: ['folder-1'] });
    expect(asked[1]!.body).toBe(LESSON_BYTES);
    expect(all.session.done).toEqual(['ready Plants.op', 'saved']);
    expect(all.session.elsewhere!.name).toBe('Plants.op');
    expect(fileKept(all)).toMatchObject({ id: 'file-7', revision: 'rev-1' });
    expect(all.tab.at.search).toBe('?drive_id=file-7');
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', '“Plants.op” is saved in Google Drive, in “Science”.']);
  });

  it('changed while it was sent, is said to be saved as it was when Save was pressed, and not as it is', async () => {
    const { all, save } = signedIn(...made());
    all.session.changedSince = true;
    await save();
    expect(all.session.notices.at(-1)).toBe('“Plants.op” is saved in Google Drive, in “Science”, as it was when you pressed Save. What has changed since is not saved yet.');
    // The next save to the new file makes that untrue. That the save is on its way is replaced by how it ended, and is no save's to take away.
    expect(all.session.noticesOfSaveTo).toEqual([null, all.session.elsewhere]);
  });

  it('takes in words still being typed before anything is asked, so that they are in the lesson whatever is answered', async () => {
    const { all, asked, save } = signedIn();
    all.session.typing = true;
    all.tab.answers.length = 0;
    await save();
    expect(all.session.done).toEqual(['typed']);
    expect(asked).toEqual([]);
  });

  it('is not asked a name for if it is one this version cannot save', async () => {
    const { all, save } = signedIn();
    all.session.cannotSave = true;
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(all.session.notices).toEqual(['This version cannot save it.']);
  });

  it('with no sign-in goes to Google, to be saved when the page is back', async () => {
    const { all, save } = signedIn();
    all.tab.holds.clear();
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(all.tab.left).toHaveLength(1);
    expect(takeThen(all.tab)).toBe('save');
  });

  it('whose token Drive will not take goes to Google, to be saved when the page is back', async () => {
    const { all, save } = signedIn(answer(401));
    await save();
    expect(keptToken(all.tab)).toBeNull();
    expect(all.tab.left).toHaveLength(1);
    expect(takeThen(all.tab)).toBe('save');
    expect(all.session.elsewhere).toBeNull();
  });

  it('that Drive will not make is kept nowhere still, and the teacher is told why in Drive’s words', async () => {
    const { all, save } = signedIn(answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    await save();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.done).toEqual(['ready Plants.op']);
    expect(fileKept(all)).toBeNull();
  });

  it('whose folder Drive no longer has is kept nowhere still, and the teacher is told', async () => {
    const { all, save } = signedIn(answer(404));
    await save();
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: Drive has no such folder for you now. ${SAVE_AS}`);
    expect(all.session.elsewhere).toBeNull();
  });
});

describe('another lesson put in the window while a lesson is saved as a new file', () => {
  it('is not given the file, nor is the file’s link put in the address, and the teacher is told the file was made', async () => {
    const drive = driveSaying(...made());
    const all = given((url, init) => {
      // As the file itself is sent, the teacher starts a new lesson and types in it.
      if (init.method === 'PUT') {
        all.session.inWindow = {};
        all.session.isDirty = true;
      }
      return drive.fetch(url, init);
    });
    keepToken(all.tab, 'a-token', 3600);
    all.tab.answers.push('Plants');
    all.choosing.chooseFolder = async () => ({ id: 'folder-1', name: 'Science' });
    await new SavingNew(all, new LessonInDrive(all)).save();

    expect(drive.asked).toHaveLength(2);
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.isDirty).toBe(true);
    expect(all.session.done).toEqual(['ready Plants.op']);
    expect(all.tab.at.search).toBe('');
    // The teacher is told that the file was made, and is not left with a notice that it is still being saved.
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', '“Plants.op” is in Google Drive, in “Science”, as it was when you pressed Save. The lesson in this window is not kept there.']);
  });
});

describe('Save pressed again while a lesson is being made a new file in Drive', () => {
  /** Drive's answers to a save over the file that was made: what the file is, where to send it, and the file as it then is. */
  const savedOver = (): Answer[] => [
    answer(200, { id: 'file-7', name: 'Plants.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-1' }),
    answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }),
    answer(200, { id: 'file-7', name: 'Plants.op', mimeType: 'application/octet-stream', headRevisionId: 'rev-2' }),
  ];
  /** A window whose first Save is held as the teacher chooses a folder, until the test lets it go on. */
  const held = (...answers: (Answer | Error)[]): Window & { choose: () => void } => {
    const window = signedIn(...answers);
    let choose!: () => void;
    const chosen = new Promise<void>((resolve) => (choose = resolve));
    window.all.choosing.chooseFolder = async () => (await chosen, { id: 'folder-1', name: 'Science' });
    return { ...window, choose };
  };

  it('is one save more, into the file that was made: no name is asked for again, and no second file is made', async () => {
    const { all, asked, save, choose } = held(...made(), ...savedOver());
    const first = save();
    all.session.changedSince = true;
    const again = save();
    choose();
    await Promise.all([first, again]);

    expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
    // The file is made, and then saved over, in its turn among the saves to it.
    expect(asked.map((each) => each.method ?? 'GET')).toEqual(['POST', 'PUT', 'GET', 'PATCH', 'PUT']);
    expect(all.session.turnsTaken).toEqual([all.session.elsewhere]);
    expect(fileKept(all)).toMatchObject({ id: 'file-7', revision: 'rev-2' });
    // It says nothing of its own, as Save on a lesson kept in Drive says nothing.
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', '“Plants.op” is saved in Google Drive, in “Science”, as it was when you pressed Save. What has changed since is not saved yet.']);
  });

  it('goes to Google for a new sign-in if Drive will not take the old one by then, as Save on a lesson kept in Drive does', async () => {
    const { all, save, choose } = held(...made(), answer(401));
    const first = save();
    void save();
    choose();
    await first;
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));
    expect(takeThen(all.tab)).toBe('save-over');
  });

  it('does nothing more if the file was not made after all: the teacher has been told, and is not asked for a name they did not ask to give', async () => {
    const { all, asked, save, choose } = held(answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    const first = save();
    const again = save();
    choose();
    await Promise.all([first, again]);
    expect(all.tab.questions).toEqual(['Save to Google Drive as:']);
    expect(asked).toHaveLength(1);
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);
    expect(all.session.turnsTaken).toEqual([]);
  });

  // It once joined the saves of whatever Drive lesson was in the window by then.
  it('does nothing once its file is made if another lesson is in the window by then, though that lesson is a Drive file’s too', async () => {
    const drive = driveSaying(...made());
    const all = given((url, init) => {
      // As the file is sent, another lesson from Drive is opened, and the first lesson discarded.
      if (init.method === 'PUT') {
        all.session.inWindow = {};
        all.session.elsewhere = lesson.keptIn({ id: 'file-9', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true, trashed: false, sha256: null });
      }
      return drive.fetch(url, init);
    });
    keepToken(all.tab, 'a-token', 3600);
    all.tab.answers.push('Plants');
    all.choosing.chooseFolder = async () => ({ id: 'folder-1', name: 'Science' });
    const lesson = new LessonInDrive(all);
    const { save } = new SavingNew(all, lesson);
    await Promise.all([save(), save()]);
    // Nothing more is asked of Drive, and the press takes no turn among the saves to the other lesson's file.
    expect(drive.asked.map((each) => each.method)).toEqual(['POST', 'PUT']);
    expect(all.session.turnsTaken).toEqual([]);
  });

  it('for another lesson that is in the window by then, is that lesson’s own new file, asked for by name', async () => {
    const { all, save, choose } = held(...made());
    const first = save();
    all.session.inWindow = {};
    all.tab.answers.push(null);
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:', 'Save to Google Drive as:']);
    choose();
    await first;
  });

  it('once the file is made, is asked afresh: a lesson then kept nowhere, as after the add-on was off and on, is a new file again', async () => {
    const { all, save } = signedIn(...made());
    await save();
    all.session.elsewhere = null;
    all.tab.answers.push(null);
    await save();
    expect(all.tab.questions).toEqual(['Save to Google Drive as:', 'Save to Google Drive as:']);
  });
});

describe('a new file in Drive that could not be made', () => {
  it('is told with what the teacher can do while the lesson is still in the window, and without it once another lesson is there', async () => {
    const refusal = (): Answer => answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } });
    const still = signedIn(refusal());
    await still.save();
    expect(still.all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);

    const drive = driveSaying(refusal());
    const all = given((url, init) => {
      all.session.inWindow = {};
      return drive.fetch(url, init);
    });
    keepToken(all.tab, 'a-token', 3600);
    all.tab.answers.push('Plants');
    all.choosing.chooseFolder = async () => ({ id: 'folder-1', name: 'Science' });
    await new SavingNew(all, new LessonInDrive(all)).save();
    expect(all.session.notices.at(-1)).toBe('“Plants.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded.');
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
    const { all, save, offAt } = signedIn(...made());
    offAt(2);
    await save();
    expect(all.session.elsewhere).toBeNull();
    expect(all.session.done).toEqual(['ready Plants.op']);
    expect(fileKept(all)).toBeNull();
    expect(all.tab.at.search).toBe('');
    // The teacher is told that the file was made, and is not left with a notice that it is still being saved.
    expect(all.session.notices).toEqual(['Saving “Plants.op” to Google Drive…', '“Plants.op” is in Google Drive, in “Science”, as it was when you pressed Save. The lesson in this window is not kept there.']);
  });

  it('as Drive turns the token down, keeps the token, sends the page nowhere, and says the save failed', async () => {
    const { all, save, offAt } = signedIn(answer(401));
    offAt(1);
    await save();
    expect(keptToken(all.tab)).toBe('a-token');
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices.at(-1)).toBe(`“Plants.op” could not be saved to Google Drive: Drive would not take the sign-in. ${SAVE_AS}`);
  });
});
