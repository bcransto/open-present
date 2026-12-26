import { describe, expect, it, vi } from 'vitest';
import { keepAccount, keepToken, keptAccount, keptToken, takeThen } from '../../../../src/addons/drive-link/kept';
import { contentHash } from '../../../../src/addons/drive-link/drive';
import { LessonInDrive } from '../../../../src/addons/drive-link/lesson-in-drive';
import { fileSaid, sentSaid } from '../../../../src/addons/drive-link/said';
import { WHILE_ON } from '../../../../src/addons/drive-link/telling';
import { blankLesson } from '../../../../src/model';
import { ElsewhereError } from '../../../../src/ui/elsewhere';
import { LESSON_BYTES, answer, driveSaying, fileKept, given } from './stand-ins';
import type { Answer, FakeGiven } from './stand-ins';

const FILE = { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream', revision: 'rev-1', canEdit: true, trashed: false, sha256: null };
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
  return { all, lesson, asked: drive.asked, save: async () => void (await elsewhere.save(LESSON_BYTES)) };
}

/** What a saving was refused with: its words, if they are words for the teacher. */
async function refused(saving: Promise<unknown>): Promise<string> {
  const error: unknown = await saving.then(() => null, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(ElsewhereError);
  const { message, advice } = error as ElsewhereError;
  return advice ? `${message} ${advice}` : message;
}

describe('a lesson kept in a Drive file', () => {
  it('is called by the file’s name, and says which file it is, to be stored with it', () => {
    const { all } = kept();
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(fileKept(all)).toEqual(FILE);
  });

  // The rule of saving has saves to one place take turns, whichever lessons they are of. So one Drive file must be one place.
  it('is kept in the one place there is for its file, however often the file is opened, and that place is as Drive last said the file is', () => {
    const { all, lesson } = kept();
    const place = all.session.elsewhere!;
    expect(lesson.keptIn({ ...FILE, name: 'Cells, renamed.op', revision: 'rev-5' })).toBe(place);
    expect(place.name).toBe('Cells, renamed.op');
    expect(fileKept(all)).toMatchObject({ id: 'file-1', revision: 'rev-5' });
    expect(lesson.keptIn({ ...FILE, id: 'file-2' })).not.toBe(place);
  });

  it('is sent to Drive though the browser never finishes storing it first: the storing is given five seconds', async () => {
    vi.useFakeTimers();
    try {
      const { all, asked, save } = kept(inDrive('rev-1'), ...taken('rev-2'));
      let storing = false;
      all.keepLesson = () => {
        storing = true;
        return new Promise(() => {});
      };
      const saving = save();
      await vi.waitFor(() => expect(storing).toBe(true));
      await vi.advanceTimersByTimeAsync(4000);
      expect(asked.map((each) => each.method ?? 'GET')).toEqual(['GET']);
      await vi.advanceTimersByTimeAsync(1500);
      await saving;
      expect(asked.map((each) => each.method ?? 'GET')).toEqual(['GET', 'PATCH', 'PUT']);
      expect(fileKept(all)).toMatchObject({ revision: 'rev-2' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('is saved over the file once Drive says the file is as it was opened, and the next saving is told from that one', async () => {
    const { all, asked, save } = kept(inDrive('rev-1'), ...taken('rev-2'), inDrive('rev-2'), ...taken('rev-3'));
    await save();
    expect(asked.map((each) => each.method ?? 'GET')).toEqual(['GET', 'PATCH', 'PUT']);
    expect(asked[2]!.body).toBe(LESSON_BYTES);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-2' });
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-3' });
  });

  it('says nothing when Save has saved it: only the save made on coming back from Google is told', async () => {
    const { all } = kept(inDrive('rev-1'), ...taken('rev-2'));
    all.session.save();
    await all.session.saving;
    expect(all.session.done).toEqual(['saved']);
    expect(all.session.notices).toEqual([]);
  });

  it('changed in Drive since it was opened is saved over only if the teacher says so', async () => {
    const { all, asked, save } = kept(inDrive('rev-9'), inDrive('rev-9'), ...taken('rev-10'));
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    expect(asked).toHaveLength(1);

    all.tab.answers.push(true);
    await save();
    expect(asked).toHaveLength(4);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-10' });
  });

  it('is not sent to a file the teacher may only look at, or that Drive no longer has, and Drive’s own words are given when it fails', async () => {
    const { asked, save } = kept(inDrive('rev-1', { capabilities: { canEdit: false } }), answer(404), answer(500, { error: { message: 'Backend Error' } }), inDrive('rev-1'), answer(403, { error: { message: 'The user’s Drive storage quota has been exceeded.' } }));
    expect(await refused(save())).toBe(`You may look at “Cells.op” in Google Drive, but not change it. ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” is no longer in Google Drive, or you may no longer open it. If you signed in with an account other than your school one, choose File > Sign In to Google Again. ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” could not be saved to Google Drive: Backend Error ${SAVE_AS}`);
    expect(await refused(save())).toBe(`“Cells.op” could not be saved to Google Drive: The user’s Drive storage quota has been exceeded. ${SAVE_AS}`);
    expect(asked.filter((each) => each.method === 'PUT')).toEqual([]);
  });

  it('that Drive took with a reply that names no file is said to be one that may not have been saved', async () => {
    const { save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), answer(200, {}));
    expect(await refused(save())).toBe(`“Cells.op” may not have been saved to Google Drive: Google Drive gave an answer that was not a file. ${SAVE_AS}`);
  });

  // The SHA-256 of the bytes the stand-in lesson gives to be saved.
  const SENT = 'a3b4b2aa12f29e8a0f8d6b6f0b0a0b9a6e0a0c0f5f3b5c7a7f8b9c0d1e2f3a4b';

  it('that seemed to fail on the way, and that Drive took all the same, is not asked about at the next saving: what Drive holds is what this window sent', async () => {
    const hash = await contentHash(LESSON_BYTES);
    expect(hash).not.toBe(SENT);
    const { all, asked, save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), new Error('The connection was lost.'), inDrive('rev-2', { sha256Checksum: hash }), ...taken('rev-3'));
    expect(await refused(save())).toBe(`“Cells.op” may not have been saved to Google Drive: Google Drive could not be reached. ${SAVE_AS}`);
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(asked).toHaveLength(6);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-3' });
  });

  it('that seemed to fail is still known for this window’s own when the file is opened here again before Drive is seen to have taken it', async () => {
    const hash = await contentHash(LESSON_BYTES);
    const { all, lesson, save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), new Error('The connection was lost.'), inDrive('rev-2', { sha256Checksum: hash }), ...taken('rev-3'));
    await refused(save());
    // Opened again, as Drive then had it: the file as it was before what was sent landed.
    all.session.open(blankLesson(), { elsewhere: lesson.keptIn(FILE), readOnly: false });
    await save();
    expect(all.tab.questions).toEqual([]);
    expect(fileKept(all)).toMatchObject({ revision: 'rev-3' });
  });

  it('that seemed to fail, when the file is then found changed and holding something else, is asked about as any change in Drive is', async () => {
    const { all, save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), new Error('The connection was lost.'), inDrive('rev-2', { sha256Checksum: SENT }), inDrive('rev-2'));
    await refused(save());
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toHaveLength(1);
    // Nor when Drive gives nothing to tell what the file holds.
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toHaveLength(2);
  });

  /** What the lesson says was last sent to its file and not answered, as it is stored with the lesson. */
  const sentKept = (all: FakeGiven): unknown => (all.session.keptElsewhere!.where as { sent?: unknown }).sent;

  // A window reloaded while a save is on its way knows nothing of that save, unless the lesson that comes back says so.
  it('is stored with the lesson, saying what is about to be sent, before the file is sent, and says so no longer once Drive has answered', async () => {
    const hash = await contentHash(LESSON_BYTES);
    const drive = driveSaying(inDrive('rev-1'), ...taken('rev-2'));
    const sending: unknown[] = [];
    const all = given((url, init) => {
      if (init.method === 'PUT') sending.push('sent');
      return drive.fetch(url, init);
    });
    all.keepLesson = async () => {
      sending.push(['stored, saying it sent', sentKept(all)]);
      return true;
    };
    keepToken(all.tab, 'a-token', 3600);
    const elsewhere = new LessonInDrive(all).keptIn(FILE);
    all.session.keepElsewhere(elsewhere);
    expect(sentKept(all)).toBeUndefined();
    await elsewhere.save(LESSON_BYTES);
    expect(sending).toEqual([['stored, saying it sent', hash], 'sent']);
    expect(sentKept(all)).toBeUndefined();
    expect(fileKept(all)).toMatchObject({ revision: 'rev-2' });
  });

  it('is sent all the same where the browser cannot store the lesson first', async () => {
    const { all, save } = kept(inDrive('rev-1'), ...taken('rev-2'));
    all.canHold = false;
    await save();
    expect(fileKept(all)).toMatchObject({ revision: 'rev-2' });
  });

  it('that Drive answered with a refusal is known not to have been taken, and is not then taken for this window’s own', async () => {
    const hash = await contentHash(LESSON_BYTES);
    const { all, save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), answer(404), inDrive('rev-2', { sha256Checksum: hash }));
    await refused(save());
    expect(sentKept(all)).toBeUndefined();
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toHaveLength(1);
  });

  it('that worked is forgotten as one that might have landed: a file that later holds those same bytes by someone else’s saving is asked about', async () => {
    const hash = await contentHash(LESSON_BYTES);
    const { all, save } = kept(inDrive('rev-1'), ...taken('rev-2'), inDrive('rev-9', { sha256Checksum: hash }));
    await save();
    expect(await refused(save())).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toHaveLength(1);
  });

  it('that Drive says it has no file for is offered Sign In to Google Again, once, whether Drive says so before the saving or as it is sent', async () => {
    const { all, save } = kept(answer(404), inDrive('rev-1'), answer(404));
    expect(all.items).toEqual([]);
    await refused(save());
    expect(all.items.map((item) => item.label)).toEqual(['Sign In to Google Again']);
    expect(await refused(save())).toContain('choose File > Sign In to Google Again.');
    expect(all.items).toHaveLength(1);

    // Chosen, it stores the lesson, drops the token and the account, and has Google ask which account, to come back for the file.
    keepAccount(all.tab, '108');
    const held = all.held;
    await all.items[0]!.run();
    expect(all.held).toBe(held + 1);
    expect(keptToken(all.tab)).toBeNull();
    expect(keptAccount(all.tab)).toBeUndefined();
    const sent = new URL(all.tab.left[0]!).searchParams;
    expect(sent.get('prompt')).toBe('select_account');
    expect(JSON.parse(sent.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
    // The lesson is the file's still, and says so, for the page that comes back.
    expect(fileKept(all)).toEqual(FILE);
  });

  it('offered for one file and then for another, with no Drive lesson in the window, signs in again for the one it was last offered for, with one item in the menu', async () => {
    const { all, lesson } = kept();
    all.session.elsewhere = null;
    lesson.offerSignInAgain('file-9');
    lesson.offerSignInAgain('file-8');
    expect(all.items).toHaveLength(1);
    all.session.isDirty = false;
    await all.items[0]!.run();
    expect(JSON.parse(new URL(all.tab.left[0]!).searchParams.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-8' });
  });

  it('offered for a file that could not be opened, signs in again for the Drive lesson that is in the window when it is chosen', async () => {
    const { all, lesson } = kept();
    lesson.offerSignInAgain('file-9');
    all.session.isDirty = false;
    await all.items[0]!.run();
    expect(JSON.parse(new URL(all.tab.left[0]!).searchParams.get('state')!)).toEqual({ nonce: 'a-nonce', driveId: 'file-1' });
  });

  it('that Drive fails to save for another reason is not offered it', async () => {
    const { all, save } = kept(answer(500, { error: { message: 'Backend Error' } }));
    await refused(save());
    expect(all.items).toEqual([]);
  });

  it('is not sent to a file that is in Drive’s trash, which Drive would take it into: the teacher is told where the file is', async () => {
    const { all, asked, save } = kept(inDrive('rev-1', { trashed: true }));
    expect(await refused(save())).toBe('“Cells.op” is in the trash in Google Drive, so it was not saved. Restore it in Drive and save again, or choose File > Save to Google Drive… to keep this lesson as a new file.');
    expect(asked).toHaveLength(1);
    expect(fileKept(all)).toEqual(FILE);
  });

  it('sent to a file that was put in the trash meanwhile is not called saved, and is known as Drive now has it, so the next saving asks nothing about it', async () => {
    const { all, asked, save } = kept(inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), inDrive('rev-2', { trashed: true }), inDrive('rev-2', { trashed: true }));
    expect(await refused(save())).toBe('“Cells.op” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash. Restore it in Drive, or choose File > Save to Google Drive… to keep this lesson as a new file.');
    expect(fileKept(all)).toMatchObject({ revision: 'rev-2' });
    expect(await refused(save())).toContain('is in the trash in Google Drive, so it was not saved.');
    expect(all.tab.questions).toEqual([]);
    expect(asked).toHaveLength(4);
  });

  it('is no longer the file’s once the window’s lesson is kept somewhere else: the address names the file no longer, and a saving then says so', async () => {
    const { all, lesson, asked, save } = kept();
    // As the add-on is told when the lesson comes to be kept in the file.
    lesson.movedOn();
    expect(all.tab.at.search).toBe('?drive_id=file-1');
    expect(lesson.file).toEqual(FILE);

    all.session.elsewhere = null;
    lesson.movedOn();
    expect(lesson.file).toBeNull();
    expect(all.tab.at.search).toBe('');
    expect(await refused(save())).toBe(`This lesson is no longer kept in Google Drive. ${SAVE_AS}`);
    expect(asked).toEqual([]);
  });

  it('leaves the address alone when it was never this lesson’s, as when a link to another lesson waits there', () => {
    const { all, lesson } = kept();
    all.session.elsewhere = null;
    all.tab.at.search = '?drive_id=file-9';
    lesson.movedOn();
    expect(all.tab.at.search).toBe('?drive_id=file-9');
  });

  it('is left as it is, address and all, by an add-on that is turned off before it is told the lesson went elsewhere', () => {
    const { all, lesson } = kept();
    lesson.movedOn();
    all.session.elsewhere = null;
    all.off = true;
    lesson.movedOn();
    expect(all.tab.at.search).toBe('?drive_id=file-1');
  });
});

describe('what a lesson says of the Drive file it is kept in', () => {
  it('is the file as Drive last said it is, brought up to date by each saving', async () => {
    const { all, save } = kept(inDrive('rev-1'), ...taken('rev-2'));
    expect(all.session.keptElsewhere).toEqual({ by: 'drive-link', where: { file: FILE } });
    await save();
    expect(all.session.keptElsewhere).toEqual({ by: 'drive-link', where: { file: { ...FILE, revision: 'rev-2' } } });
  });

  it('is not read if the file’s ID is not one a Drive file can have, or its name is not a lesson’s: the lesson is then kept nowhere', () => {
    for (const file of [{ ...FILE, id: 'file 1' }, { ...FILE, id: '../file-1' }, { ...FILE, id: 'a&b=c' }, { ...FILE, id: '' }, { ...FILE, name: 'Budget.xlsx' }, { ...FILE, name: '' }]) {
      expect(fileSaid({ by: 'drive-link', where: { file } }), JSON.stringify(file)).toBeNull();
    }
  });

  it('is read only if this add-on wrote it and it is a whole file', () => {
    expect(fileSaid({ by: 'drive-link', where: { file: FILE } })).toEqual(FILE);
    // Whether the teacher may save it is asked of Drive at each saving, so not known is taken for yes.
    expect(fileSaid({ by: 'drive-link', where: { file: { id: 'file-1', name: 'Cells.op', mimeType: 'application/zip' } } })).toEqual({ id: 'file-1', name: 'Cells.op', mimeType: 'application/zip', revision: null, canEdit: true, trashed: false, sha256: null });
    for (const said of [null, { by: 'another-add-on', where: { file: FILE } }, { by: 'drive-link', where: null }, { by: 'drive-link', where: 'file-1' }, { by: 'drive-link', where: { file: { id: 'file-1', name: 'Cells.op' } } }, { by: 'drive-link', where: { file: { ...FILE, id: 7 } } }]) {
      expect(fileSaid(said), JSON.stringify(said)).toBeNull();
    }
  });
});

describe('a lesson in the window that says it is a Drive file’s, as one brought back after a reload does', () => {
  /** A window with a lesson in it that was stored with this, and an add-on just started. */
  function broughtBack(said: unknown, ...answers: (Answer | Error)[]): { all: FakeGiven; lesson: LessonInDrive; asked: ReturnType<typeof driveSaying>['asked'] } {
    const drive = driveSaying(...answers);
    const all = given(drive.fetch);
    all.session.said = said as FakeGiven['session']['said'];
    return { all, lesson: new LessonInDrive(all), asked: drive.asked };
  }
  const SAID = { by: 'drive-link', where: { file: FILE } };

  it('and says what it last sent to the file, in a save that was not answered, is not asked about a file that holds just that, and is asked about one that holds anything else', async () => {
    const hash = await contentHash(LESSON_BYTES);
    for (const [holds, questions] of [[hash, 0], ['0'.repeat(64), 1]] as const) {
      const { all, lesson } = broughtBack({ by: 'drive-link', where: { file: FILE, sent: hash } }, inDrive('rev-2', { sha256Checksum: holds }), ...taken('rev-3'));
      keepToken(all.tab, 'a-token', 3600);
      lesson.takeUp();
      // It says so still, for the next window that comes back with it.
      expect(all.session.keptElsewhere).toEqual({ by: 'drive-link', where: { file: FILE, sent: hash } });
      await all.session.elsewhere!.save(LESSON_BYTES).catch(() => {});
      expect(all.tab.questions).toHaveLength(questions);
    }
  });

  it('says what it sent only in a SHA-256 as Drive writes one, and only as this add-on’s: anything else stored there is taken for nothing', () => {
    const sent = 'ab'.repeat(32);
    expect(sentSaid({ by: 'drive-link', where: { file: FILE, sent } })).toBe(sent);
    for (const stored of [undefined, null, 7, '', 'ab', sent.toUpperCase(), `${sent}0`, { sent }]) expect(sentSaid({ by: 'drive-link', where: { file: FILE, sent: stored } })).toBeNull();
    expect(sentSaid({ by: 'another-add-on', where: { file: FILE, sent } })).toBeNull();
    expect(sentSaid({ by: 'drive-link', where: null })).toBeNull();
    expect(sentSaid(null)).toBeNull();
  });

  it('is taken up as that file’s, with nothing asked of Drive and no sign-in needed, and its link is put in the address', () => {
    const { all, lesson, asked } = broughtBack(SAID);
    lesson.takeUp();
    expect(lesson.file).toEqual(FILE);
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(all.tab.at.search).toBe('?drive_id=file-1');
    expect(asked).toEqual([]);
    expect(all.tab.left).toEqual([]);
    expect(all.session.notices).toEqual([]);
  });

  it('that was left behind is taken up with the teacher told what it is, which is said to be so while it is kept in that file and not saved there', () => {
    const { all, lesson } = broughtBack(SAID);
    all.session.leftBehind = true;
    lesson.takeUp();
    expect(all.session.notices).toEqual(['This is “Cells.op” with changes that were not saved, as it was left earlier. The file in Google Drive may be newer: Save will ask before replacing it.']);
    expect(all.session.noticesAbout).toEqual([{ notSavedIn: all.session.elsewhere }]);
  });

  it('taken up, is saved to that file by Save, which asks Drive then whether the file has changed since it was opened', async () => {
    const { all, lesson, asked } = broughtBack(SAID, inDrive('rev-5'));
    keepToken(all.tab, 'a-token', 3600);
    lesson.takeUp();
    expect(await refused(all.session.elsewhere!.save(LESSON_BYTES))).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toEqual(['“Cells.op” was changed in Google Drive after it was opened here.\n\nReplace it with the lesson in this window?']);
    expect(asked).toHaveLength(1);
  });

  it('taken up already, is left in the place it is kept in', () => {
    const { all, lesson } = broughtBack(SAID);
    lesson.takeUp();
    const place = all.session.elsewhere;
    lesson.takeUp();
    expect(all.session.elsewhere).toBe(place);
  });

  // A safety rule: where it is not known which saving of the file the lesson came from, any saving of it may be someone else's.
  it('that says no version of its file is asked about at Save, whatever version Drive has', async () => {
    const { all, lesson, asked } = broughtBack({ by: 'drive-link', where: { file: { id: 'file-1', name: 'Cells.op', mimeType: 'application/octet-stream' } } }, inDrive('rev-1'));
    keepToken(all.tab, 'a-token', 3600);
    lesson.takeUp();
    expect(lesson.file).toMatchObject({ revision: null });
    expect(await refused(all.session.elsewhere!.save(LESSON_BYTES))).toBe(`“Cells.op” was not saved. ${SAVE_AS}`);
    expect(all.tab.questions).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  // Whatever the page's address names, and whatever else is in the tab: only what the lesson itself says counts.
  it('is not taken up when the lesson says nothing, or says another add-on keeps it, or what it says is no file', () => {
    for (const said of [null, { by: 'another-add-on', where: { file: FILE } }, { by: 'drive-link', where: { file: { name: 'Cells.op' } } }]) {
      const { all, lesson } = broughtBack(said);
      all.tab.at.search = '?drive_id=file-1';
      lesson.takeUp();
      expect(lesson.file, JSON.stringify(said)).toBeNull();
      expect(all.session.elsewhere).toBeNull();
    }
  });

  it('is not taken up when the lesson is kept in a file on this Mac, or something keeps it already', () => {
    const onThisMac = broughtBack(SAID);
    onThisMac.all.session.file = {};
    onThisMac.lesson.takeUp();
    expect(onThisMac.all.session.elsewhere).toBeNull();

    const keptAlready = broughtBack(SAID);
    const another = { name: 'Other.op', kept: { by: 'another-add-on', where: 1 }, save: async () => {} };
    keptAlready.all.session.elsewhere = another;
    keptAlready.lesson.takeUp();
    expect(keptAlready.all.session.elsewhere).toBe(another);
    expect(keptAlready.lesson.file).toBeNull();
  });
});

describe('the add-on turned off with a Drive file’s lesson in the window', () => {
  it('keeps the lesson no longer and takes the file’s link out of the address, and the lesson still says which file it is', () => {
    const { all, lesson } = kept();
    lesson.movedOn();
    lesson.letGo();
    expect(all.session.elsewhere).toBeNull();
    expect(lesson.file).toBeNull();
    expect(all.tab.at.search).toBe('');
    expect(fileKept(all)).toEqual(FILE);
    // The lesson is marked Edited from then on, with nothing in it changed: the teacher is told why, and that nothing is lost.
    expect(all.session.notices).toEqual(['“Cells” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.']);
    // Which is so while the lesson is kept nowhere.
    expect(all.session.noticesAbout).toEqual([{ kept: null }]);

    // Turned on again, it takes the lesson up.
    const again = new LessonInDrive(all);
    again.takeUp();
    expect(again.file).toEqual(FILE);
  });

  // A page loaded again at a Drive file's link turns the add-on on.
  it('does nothing to a lesson that is no Drive file’s, and takes the link of one that was to be opened out of the address, and nothing else', () => {
    const { all, lesson } = kept();
    all.session.elsewhere = null;
    all.tab.at.search = '?other=1&drive_id=file-9';
    lesson.letGo();
    expect(all.tab.at.search).toBe('?other=1');
    expect(all.session.notices).toEqual([]);
  });
});

describe('the add-on turned off while a lesson is saved to its Drive file', () => {
  /** Has Drive answer its nth request only once the add-on has been turned off, as the teacher would turn it off meanwhile. */
  function offAt(nth: number, ...answers: (Answer | Error)[]): ReturnType<typeof kept> {
    const window = kept(...answers);
    const { drive } = window.all;
    let asks = 0;
    window.all.drive = async (url, init) => {
      asks += 1;
      if (asks === nth) {
        window.lesson.letGo();
        window.all.off = true;
      }
      return drive(url, init);
    };
    return window;
  }
  const OFF = `Google Drive was turned off before “Cells.op” was saved there. ${SAVE_AS}`;

  // Sent to Google, the page would come back with the add-on on again, and save: turning it off would be undone without a word.
  it('sends the page nowhere when Drive then says the sign-in has run out, before the file is sent or as it is, and says what became of the save', async () => {
    for (const window of [offAt(1, answer(401)), offAt(2, inDrive('rev-1'), answer(401))]) {
      expect(await refused(window.save())).toBe(OFF);
      expect(window.all.tab.left).toEqual([]);
      expect(takeThen(window.all.tab)).toBeNull();
      expect(keptToken(window.all.tab)).toBe('a-token');
    }
  });

  // Storing is for a trip to Google that is not to be made, and can take seconds in a browser whose storage does not answer.
  it('is told so at once, with the lesson not stored for a trip first', async () => {
    const { all, save } = offAt(1, answer(401));
    all.keepLesson = () => new Promise<boolean>(() => {});
    const told = refused(save());
    expect(await Promise.race([told, new Promise((later) => setTimeout(() => later('still waiting'), 50))])).toBe(OFF);
  });

  // What it is told while the add-on is on names items of the File menu that have gone with it.
  it('is told what became of the save with only what can be done then: with no such file, or the file in the trash before the save or by its end', async () => {
    const trashed = '“Cells.op” is in the trash in Google Drive, so it was not saved.';
    const put = '“Cells.op” was put in the trash in Google Drive as it was saved, so the lesson was saved into a file in the trash.';
    const gone = '“Cells.op” is no longer in Google Drive, or you may no longer open it.';
    for (const [window, said] of [
      [offAt(1, answer(404)), gone],
      [offAt(2, inDrive('rev-1'), answer(404)), gone],
      [offAt(1, inDrive('rev-1', { trashed: true })), trashed],
      [offAt(3, inDrive('rev-1'), answer(200, {}, { Location: 'https://www.googleapis.com/upload/there' }), inDrive('rev-2', { trashed: true })), put],
    ] as const) {
      expect(await refused(window.save())).toBe(`${said} ${SAVE_AS}`);
      expect(window.all.items).toEqual([]);
    }
  });

  it('takes away what was said of a save that failed while it was on, where that names what is in the menu only then, and leaves what is so still', async () => {
    for (const [answers, by] of [[[answer(404)], WHILE_ON], [[inDrive('rev-1', { trashed: true })], WHILE_ON], [[answer(500)], null]] as const) {
      const { all } = kept(...answers);
      all.session.save();
      await all.session.saving;
      expect(all.session.noticesBy).toEqual([by]);
    }
  });

  it('neither asks nor sends the page to sign in again when it is turned off as the lesson is stored for that', async () => {
    const { all, lesson } = kept();
    lesson.offerSignInAgain('file-1');
    all.keepLesson = async () => {
      all.off = true;
      return false;
    };
    await all.items[0]!.run();
    expect([all.tab.questions, all.tab.left, keptToken(all.tab)]).toEqual([[], [], 'a-token']);
  });

  it('sends the page nowhere when it is turned off as the lesson is stored for the trip, whether or not it could be', async () => {
    for (const stored of [true, false]) {
      const { all, save } = kept(answer(401));
      all.keepLesson = async () => {
        all.off = true;
        return stored;
      };
      expect(await refused(save())).toBe(OFF);
      expect(all.tab.left).toEqual([]);
      expect(takeThen(all.tab)).toBeNull();
    }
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
    expect(fileKept(all)).toEqual(FILE);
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

  // A sign-in runs out every hour, so a save that must go to Google first is an ordinary one. It once waited on the browser's storage for ever.
  it('keeps the page where it is, and says why, when the browser has not stored the lesson after five seconds: the save has failed, and does not wait for ever', async () => {
    vi.useFakeTimers();
    try {
      const { all, save } = kept(answer(401));
      all.keepLesson = () => new Promise(() => {});
      const saving = refused(save());
      await vi.advanceTimersByTimeAsync(5000);
      expect(await saving).toBe(`You need to sign in to Google again, and this browser cannot hold “Cells.op” while you do. ${SAVE_AS}`);
      expect(all.tab.left).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the page where it is, and says why, when the browser cannot hold the lesson', async () => {
    const { all, save } = kept(answer(401));
    all.canHold = false;
    expect(await refused(save())).toBe(`You need to sign in to Google again, and this browser cannot hold “Cells.op” while you do. ${SAVE_AS}`);
    expect(all.tab.left).toEqual([]);
    expect(fileKept(all)).toEqual(FILE);
    expect(keptToken(all.tab)).toBe('a-token');
  });
});

describe('the lesson that was on its way to Drive when the page went to Google', () => {
  it('is saved under its file’s name when the page is back, marked as saved, and the teacher is told', async () => {
    const { all, lesson, asked } = kept(inDrive('rev-1'), ...taken('rev-2'));
    lesson.saveAfterSigningIn('file-1');
    await all.session.saving;
    expect(all.session.done).toEqual(['saved']);
    expect(all.session.notices).toEqual(['“Cells.op” is saved in Google Drive.']);
    // That it is saved stays so, whatever is saved next.
    expect(all.session.noticesAbout).toEqual([{ kept: all.session.elsewhere }]);
    expect(asked).toHaveLength(3);
  });

  // Nothing is saved unasked: Save was pressed for that file's lesson, and for no other.
  it('is not saved if the lesson that came back with the page is not the lesson of the file the page went for', async () => {
    const { all, lesson, asked } = kept();
    expect(lesson.saveAfterSigningIn('file-9')).toBe(false);
    await all.session.saving;
    expect(asked).toEqual([]);
    expect(all.session.done).toEqual([]);
    all.session.elsewhere = null;
    expect(lesson.saveAfterSigningIn('file-1')).toBe(false);
  });

  it('changed since Save was pressed, is said to be saved as it was then, and not as it is', async () => {
    const { all, lesson } = kept(inDrive('rev-1'), ...taken('rev-2'));
    all.session.changedSince = true;
    lesson.saveAfterSigningIn('file-1');
    await all.session.saving;
    expect(all.session.notices).toEqual(['“Cells.op” is saved in Google Drive as it was when it was sent. What has changed since is not saved yet.']);
    // The next save to the file makes that untrue, and no save to anywhere else does.
    expect(all.session.noticesAbout).toEqual([{ changedSince: all.session.elsewhere }]);
  });

  it('is not saved, and the page does not go to Google again, when Drive will not take the new sign-in either: the teacher is told to save again', async () => {
    const { all, lesson } = kept(answer(401));
    lesson.saveAfterSigningIn('file-1');
    await all.session.saving;
    expect(all.session.notices).toEqual([`Google signed you in, but Drive would not take it, so “Cells.op” was not saved. Choose File > Save to try again. ${SAVE_AS}`]);
    expect(all.tab.left).toEqual([]);
    expect(all.session.done).toEqual([]);
  });

  it('that Drive would not take the new sign-in for is the Drive file’s still, and the next Save goes to Google for another sign-in', async () => {
    const { all, lesson, save } = kept(answer(401));
    lesson.saveAfterSigningIn('file-1');
    await all.session.saving;
    expect(all.session.elsewhere!.name).toBe('Cells.op');
    expect(fileKept(all)).toEqual(FILE);
    // The token Drive turned down is dropped, so Save does not try it again.
    expect(keptToken(all.tab)).toBeNull();

    void save();
    await vi.waitFor(() => expect(all.tab.left).toHaveLength(1));
    expect(takeThen(all.tab)).toBe('save-over');
  });

  it('is not marked as saved, nor said to be, if another lesson is in the window by the time Drive has taken it', async () => {
    const { all, lesson } = kept(inDrive('rev-1'), ...taken('rev-2'));
    lesson.saveAfterSigningIn('file-1');
    const saving = all.session.saving;
    all.session.movedOn = true;
    await saving;
    expect(all.session.done).toEqual([]);
    expect(all.session.notices).toEqual([]);
  });

  it('is not marked as saved, nor said to be, if it was put somewhere else while it was sent', async () => {
    const { all, lesson } = kept(inDrive('rev-1'), ...taken('rev-2'));
    lesson.saveAfterSigningIn('file-1');
    const saving = all.session.saving;
    all.session.elsewhere = null;
    await saving;
    expect(all.session.done).toEqual([]);
    expect(all.session.notices).toEqual([]);
  });

  it('is not marked as saved, nor said to be, if the add-on was turned off while it was sent', async () => {
    const { all, lesson } = kept(inDrive('rev-1'), ...taken('rev-2'));
    lesson.saveAfterSigningIn('file-1');
    const saving = all.session.saving;
    // Turned off, the add-on lets the lesson go.
    all.off = true;
    lesson.letGo();
    await saving;
    expect(all.session.done).toEqual([]);
    // Only what was said as the add-on was turned off.
    expect(all.session.notices).toEqual(['“Cells” in this window is no longer kept in Google Drive. Its file in Drive is as it was last saved. Save will ask where to keep this lesson.']);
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

  it('stays, and says why, when the browser has not stored a lesson with changes after five seconds', async () => {
    vi.useFakeTimers();
    try {
      const { all, lesson } = kept();
      all.keepLesson = () => new Promise(() => {});
      const going = lesson.signInThen('open');
      await vi.advanceTimersByTimeAsync(5000);
      expect(await going).toBe(false);
      expect(all.session.notices).toEqual([`You need to sign in to Google, and this browser cannot hold “Cells” while you do. ${SAVE_AS}`]);
      expect(all.tab.left).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays, and says nothing, when the add-on is turned off while the lesson is stored, whether or not it could be', async () => {
    for (const stored of [true, false]) {
      const { all, lesson } = kept();
      all.keepLesson = async () => {
        all.off = true;
        return stored;
      };
      expect(await lesson.signInThen('open')).toBe(false);
      expect([all.tab.left, all.session.notices, takeThen(all.tab), keptToken(all.tab)]).toEqual([[], [], null, 'a-token']);
    }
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
