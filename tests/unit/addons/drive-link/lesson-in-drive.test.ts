import { describe, expect, it, vi } from 'vitest';
import { keepToken, keptOpen, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { ElsewhereError } from '../../../../src/ui/elsewhere';
import { LESSON_BYTES, answer, driveSaying, given } from './stand-ins';
import type { Answer, FakeGiven } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true };
/** What Drive says the file is, at a revision. */
const inDrive = (revision: string, more: object = {}): Answer => answer(200, { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', headRevisionId: revision, ...more });
const SAVE_AS = 'File > Save As keeps the lesson in this window on this Mac.';
/** Drive's answers to a saving that goes through: where to send the file, and the file as it then is. */
const taken = (revision: string): Answer[] => [answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), inDrive(revision)];

/** A window signed in, whose lesson is the Drive file's. */
function kept(...answers: (Answer | Error)[]): { all: FakeGiven; lesson: LessonInDrive; asked: ReturnType<typeof driveSaying>['asked']; save: () => Promise<void> } {
  const drive = driveSaying(...answers);
  const all = given(drive.fetch);
  keepToken(all.tab, 'a-token', 3600);
  const lesson = new LessonInDrive(all);
  const elsewhere = lesson.keptIn(FILE);
  all.session.keepElsewhere(elsewhere);
  return { all, lesson, asked: drive.asked, save: () => elsewhere.save(LESSON_BYTES) };
}

/** What a saving was refused with: its words, if they are words for the teacher. */
async function refused(saving: Promise<void>): Promise<string> {
  const error: unknown = await saving.then(() => null, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(ElsewhereError);
  return (error as Error).message;
}

describe('a lesson kept in a Drive file', () => {
  it('is called by the file’s name, and the tab keeps which file it is', () => {
    const { all } = kept();
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
  });

  it('is saved over the file once Drive says the file is as it was opened, and the next saving is told from that one', async () => {
    const { all, asked, save } = kept(inDrive('rev-1'), ...taken('rev-2'), inDrive('rev-2'), ...taken('rev-3'));
    await save();
    expect(asked.map((each) => each.method ?? 'GET')).toEqual(['GET', 'PATCH', 'PUT']);
    expect(asked[2]!.body).toBe(LESSON_BYTES);
    expect(keptOpen(all.tab)!.file.revision).toBe('rev-2');
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(keptOpen(all.tab)!.file.revision).toBe('rev-3');
  });

  it('changed in Drive since it was opened is saved over only if the teacher says so', async () => {
    const { all, asked, save } = kept(inDrive('rev-9'), inDrive('rev-9'), ...taken('rev-10'));
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    expect(asked).toHaveLength(1);

    all.tab.answers.push(true);
    await save();
    expect(asked).toHaveLength(4);
    expect(keptOpen(all.tab)!.file.revision).toBe('rev-10');
  });

  it('is not sent to a file the teacher may only look at, or that Drive no longer has, and Drive’s own words are given when it fails', async () => {
    const { asked, save } = kept(inDrive('rev-1', { capabilities: { canEdit: false } }), answer(404), answer(500, { error: { message: 'Backend Error' } }), inDrive('rev-1'), answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    expect(await refused(save())).toBe(`You may look at “Cells.op” in Google Drive, but not change it. ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” is no longer in Google Drive, or you may no longer open it. ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” could not be saved to Google Drive: Backend Error ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);
    expect(asked.filter((each) => each.method === 'PUT')).toEqual([]);
  });

  it('is no longer the file’s once the window’s lesson is kept somewhere else, and a saving then says so', async () => {
    const { all, lesson, asked, save } = kept();
    all.tab.at.search = '?drive_id=file-1';
    lesson.movedOn();
    expect(keptOpen(all.tab)).not.toBeNull();

    all.session.elsewhere = null;
    lesson.movedOn();
    expect(keptOpen(all.tab)).toBeNull();
    expect(all.tab.at.search).toBe('');
    expect(await refused(save())).toBe(`This lesson is no longer kept in Google Drive. ${SAVE_AS}`);
    expect(asked).toEqual([]);
  });
});

describe('a lesson put somewhere else while it is sent to its Drive file', () => {
  it('is not kept by the tab as that file’s again when Drive has taken it', async () => {
    const drive = driveSaying(inDrive('rev-1'), ...taken('rev-2'));
    let lesson!: LessonInDrive;
    // As the file itself is sent, the teacher saves the lesson to a file on this Mac.
    const all = given((url, init) => {
      if (init.method === 'PUT') {
        all.session.elsewhere = null;
        lesson.movedOn();
      }
      return drive.fetch(url, init);
    });
    keepToken(all.tab, 'a-token', 3600);
    lesson = new LessonInDrive(all);
    const elsewhere = lesson.keptIn(FILE);
    all.session.keepElsewhere(elsewhere);
    all.tab.at.search = '?drive_id=file-1';

    await elsewhere.save(LESSON_BYTES);
    expect(drive.asked).toHaveLength(3);
    expect(keptOpen(all.tab)).toBeNull();
    expect(all.tab.at.search).toBe('');
  });

  it('is the file’s still, by what the tab keeps and the address, if the add-on is turned off before it is told', () => {
    // Turned off, the add-on does nothing more to the window or the tab. Turned on again, it finds the lesson as it left it.
    const { all, lesson } = kept();
    all.tab.at.search = '?drive_id=file-1';
    all.session.elsewhere = null;
    all.off = true;
    lesson.movedOn();
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(all.tab.at.search).toBe('?drive_id=file-1');
  });
});

describe('a sign-in that has run out as a lesson is saved to its Drive file', () => {
  it('sends the page to Google for that file, once the browser holds the lesson, and keeps that it is to be saved, for the page that comes back and no other', async () => {
    const { all, save } = kept(answer(401));
    const saving = vi.fn();
    void save().then(saving, saving);
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));

    expect(all.held).toBe(1);
    // Which file it is says nothing of a save to make. That is kept apart, and is taken by the next page whatever it is.
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(takeThen(all.tab)).toBe('save-over');
    expect(takeThen(all.tab)).toBeNull();
    expect(keptToken(all.tab)).toBeNull();
    const sent = new URL(all.tab.left[0]!);
    expect(JSON.parse(sent.searchParams.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
    expect(sent.searchParams.get('redirect_uri')).toBe('https://app.example/open-present/');
    // The saving is neither over nor failed: the page has gone.
    expect(saving).not.toHaveBeenCalled();
  });

  it('does the same when Drive turns the token down only as the file is sent', async () => {
    const { all, save } = kept(inDrive('rev-1'), answer(401));
    void save();
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));
    expect(takeThen(all.tab)).toBe('save-over');
  });

  it('keeps the page where it is, and says why, when the browser cannot hold the lesson', async () => {
    const { all, save } = kept(answer(401));
    all.canHold = false;
    expect(await refused(save())).toBe(`You need to sign in to Google again, and this browser cannot hold “Cells.op” while you do. ${SAVE_AS}`);
    expect(all.tab.left).toEqual([]);
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    expect(keptToken(all.tab)).toBe('a-token');
  });
});

describe('the lesson that was on its way to Drive when the page went to Google', () => {
  it('is saved under its file’s name when the page is back, marked as saved, and the teacher is told', async () => {
    const { all, lesson, asked } = kept(inDrive('rev-1'), ...taken('rev-2'));
    await lesson.saveAfterSigningIn();
    expect(all.session.done).toEqual(['ready Cells.op', 'saved']);
    expect(all.session.notices).toEqual(['“Cells.op” is saved in Google Drive.']);
    expect(asked).toHaveLength(3);
  });

  it('is not saved, and the page does not go to Google again, when Drive will not take the new sign-in either: the teacher is told to save again', async () => {
    const { all, lesson } = kept(answer(401));
    await lesson.saveAfterSigningIn();
    expect(all.session.notices).toEqual([`Google signed you in, but Drive would not take it, so “Cells.op” was not saved. Choose File > Save to try again. ${SAVE_AS}`]);
    expect(all.tab.left).toEqual([]);
    expect(all.session.done).toEqual(['ready Cells.op']);
  });

  it('that Drive would not take the new sign-in for is the Drive file’s still, and the next Save goes to Google for another sign-in', async () => {
    const { all, lesson, save } = kept(answer(401));
    await lesson.saveAfterSigningIn();
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(keptOpen(all.tab)).toEqual({ file: FILE });
    // The token Drive turned down is dropped, so Save does not try it again.
    expect(keptToken(all.tab)).toBeNull();

    void save();
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));
    expect(takeThen(all.tab)).toBe('save-over');
  });

  it('is refused, as every other save of it is, if it is one this version cannot save, and nothing is asked of Drive', async () => {
    const { all, lesson, asked } = kept();
    all.session.cannotSave = true;
    await lesson.saveAfterSigningIn();
    expect(all.session.notices).toEqual(['This version cannot save it.']);
    expect(all.session.done).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('is not marked as saved, nor said to be, if the add-on was turned off while it was sent', async () => {
    const { all, lesson } = kept(inDrive('rev-1'), ...taken('rev-2'));
    const saving = lesson.saveAfterSigningIn();
    all.off = true;
    await saving;
    expect(all.session.done).toEqual(['ready Cells.op']);
    expect(all.session.notices).toEqual([]);
  });
});

describe('going to Google from the File menu', () => {
  it('holds a lesson with changes in the browser first, drops the token, and goes for the lesson’s Drive file', async () => {
    const { all, lesson } = kept();
    expect(await lesson.signInThen('save')).toBe(true);
    expect(all.held).toBe(1);
    expect(keptToken(all.tab)).toBeNull();
    expect(JSON.parse(new URL(all.tab.left[0]!).searchParams.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
  });

  it('stays, and says why, when the browser cannot hold a lesson with changes', async () => {
    const { all, lesson } = kept();
    all.canHold = false;
    expect(await lesson.signInThen('open')).toBe(false);
    expect(all.session.notices).toEqual([`You need to sign in to Google, and this browser cannot hold “Cells” while you do. ${SAVE_AS}`]);
    expect(all.tab.left).toEqual([]);
    expect(keptToken(all.tab)).toBe('a-token');
  });

  it('asks nothing of the browser for a lesson with no changes', async () => {
    const { all, lesson } = kept();
    all.session.isDirty = false;
    all.canHold = false;
    expect(await lesson.signInThen('settings')).toBe(true);
    expect(all.held).toBe(0);
    expect(all.tab.left).toHaveLength(1);
  });
});
