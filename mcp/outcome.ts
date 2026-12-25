/**
 * What came of saving a lesson, or making one, once it was sent: whether
 * the lesson was changed, the revision the caller may go on from, and what
 * else they are to be told. A store gives it back; the words it is told in,
 * and whether the change log has a line for it, are decided here, once, for
 * every store.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { inALine } from './error-text.ts';
import { Unavailable } from './store.ts';

/**
 * Why it is not known: Drive could not be asked in time; the answer was lost
 * and then what the lesson held could not be looked at, or the lesson is no
 * longer in the folder, or it was saved since and its versions could not be
 * read, or do not say whether this was among them; or, for a new lesson,
 * there is no file of the id it was sent with, as Drive may have made it
 * under one of its own.
 */
export type NotKnownWhy = 'no answer' | 'not looked at' | 'gone' | 'versions unread' | 'not listed' | 'not under its id';

/** Something more of a saving that the caller is to know. */
export type Told =
  /** Another save came just before this one, and this one was saved over it. */
  | { of: 'cameBefore' }
  /** This one was saved, and another came just after it: the lesson holds that one now. */
  | { of: 'savedOver' }
  /** Whether another save came at the same moment could not be found out. */
  | { of: 'notFoundOut' }
  /** What the lesson held once it was saved could not be looked at. */
  | { of: 'notLookedAt' }
  /** Another lesson of the name was made at the same moment. */
  | { of: 'twin' }
  /** Whether another lesson of the name was made at the same moment could not be found out. */
  | { of: 'twinNotFoundOut' }
  /** It was made, and Drive did not say under which id. */
  | { of: 'noId' }
  /** Saved, and since put in the bin or moved out of the folder. */
  | { of: 'leftFolder' }
  /** Drive's answer to the sending says other bytes were saved than were sent. */
  | { of: 'answerWrong' }
  /** Why it is not known whether it was saved or made. */
  | { of: 'notKnown'; why: NotKnownWhy }
  /** Not saved, as the Drive the lessons are in is full. */
  | { of: 'full' }
  /** Not saved, as Drive would not take it: with Drive's own words, when it gave them. */
  | { of: 'refused'; words: string | null }
  /** The sign-in is the trouble, turned down by Google or its file not usable as it is (`file`): the words say how to put it right. */
  | { of: 'signIn'; words: string; file?: true };

/** What came of it. */
export interface Outcome {
  /** Whether the lesson was changed, or made, by this call. */
  changed: 'yes' | 'no' | 'not known';
  /** The lesson's id: for one made, its new one, or null when that is not known. */
  id: string | null;
  name: string;
  /**
   * The revision the caller may go on from: that of what was sent, once it
   * was saved, even if another save has come since, so that a change made
   * from what the reply describes is refused when the lesson is no longer
   * that. Null when it was not saved, or that is not known.
   */
  revision: string | null;
  told: Told[];
  /** What is known of how it went, for the fault log: never told to the caller. */
  detail: string;
}

/** Which tool saved it: one changes a lesson, the other makes one. */
export type Saving = 'change_lesson' | 'create_lesson';

/** The words for the caller: a note beside what was saved, or the refusal, for one not saved or not known. */
export function wordsOf(saving: Saving, outcome: Outcome): string {
  const { name } = outcome;
  const made = saving === 'create_lesson';
  const signIn = outcome.told.find((each) => each.of === 'signIn');
  const first = signIn ? [signIn.words] : [];
  const done = made ? 'made' : 'saved';
  if (outcome.changed === 'no') {
    const refused = outcome.told.find((each) => each.of === 'refused');
    const why = outcome.told.some((each) => each.of === 'full')
      ? `The Google Drive the lessons are in is full, so ${name} was not ${done}.`
      : refused
        ? `Google Drive would not let the server ${made ? 'make' : 'save'} ${name}, so it was not ${done}${refused.words ? `: ${refused.words}` : '. Ask again.'}`
        : signIn
          ? `So ${made ? `${name} was not made` : 'the change was not saved'}.`
          : outcome.told.some((each) => each.of === 'leftFolder')
            ? `Google Drive lost what was being sent to save ${name}, and the lesson does not hold it, so the change was not saved. ${name} is no longer among the lessons: it has been put in the trash or moved out of the folder. list_lessons gives those there are.`
            : `Google Drive lost what was being sent to save ${name}, and the lesson does not hold it, so the change was not saved. Ask again.`;
    return [...first, why].join(' ');
  }
  if (outcome.changed === 'not known') {
    const because = outcome.told.find((each) => each.of === 'notKnown')?.why;
    const lost = "Google Drive's answer was lost";
    const why = signIn
      ? `the sign-in ${signIn.file ? 'could not be used' : 'was turned down'} part way through ${made ? 'making' : 'saving'} it`
      : outcome.told.some((each) => each.of === 'answerWrong')
        ? `Google Drive's answer to the sending says other than was sent was ${done}`
        : {
            'no answer': 'Google Drive could not be asked in time how it went',
            'not looked at': `${lost}, and what it then held could not be looked at in time`,
            gone: `${lost}, and ${name} is no longer among the lessons: it has been put in the trash or moved out of the folder`,
            'versions unread': `${lost}, the lesson has been saved since, and its versions in Drive could not be read`,
            'not listed': `${lost}, the lesson has been saved since, and Drive's list of its versions does not say whether this change was among them`,
            'not under its id': `${lost}, and there is no file of the id it was sent with, as Drive may have made it under one of its own`,
            none: `${lost}`,
          }[because ?? 'none'];
    const after =
      made || because === 'gone'
        ? `List the lessons to see. If ${name} is not there, it was not ${done}${made ? ', and it can be made again as it was. If it was, making it again is refused as a name that is taken, so it is never made twice.' : ', or has since left the folder.'}`
        : 'Describe the lesson to see. If it is still the revision the change was sent with, the change was not saved, and it can be sent again as it was. If it was saved, sending it again is refused as not that revision, so a change is never made twice.';
    return [...first, `It is not known whether ${name} was ${done}: ${why}. ${after}`].join(' ');
  }
  const history = "the lesson's version history in Google Drive (Manage versions)";
  const words = outcome.told.map((each): string => {
    switch (each.of) {
      case 'signIn':
      case 'answerWrong':
      case 'notKnown':
      case 'full':
      case 'refused':
        return '';
      case 'leftFolder':
        return `Since it was ${done}, ${name} has been put in the trash, or moved out of the folder, in Google Drive: it is no longer among the lessons. list_lessons gives those there are.`;
      case 'cameBefore':
        return `Another save of ${name} came in Drive at the same moment as this one, just before it, and this one was saved over it. What that save held is not in the lesson now: it is in ${history}, which keeps it for 30 days, or less once the lesson has 100 versions.`;
      case 'savedOver':
        return made
          ? `${name} was made, and another save of it came in Drive just after, so it now holds that one, and what was made is in ${history}. The revision given is what was made, which the lesson is no longer: describe it again before changing it.`
          : `This change was saved, and another save of ${name} came in Drive just after it, so the lesson now holds that one, and this change is in ${history}. The revision given is this change's, which the lesson is no longer: describe the lesson again before changing it.`;
      case 'notFoundOut':
        return `It could not be found out whether another save of ${name} came in Drive at the same moment as this one. If one did, what it held is in ${history}.`;
      case 'notLookedAt':
        return made
          ? `${name} was made, but what Drive held once it was could not be looked at: describe it before changing it.`
          : `The change to ${name} was saved, but what Drive held once it was could not be looked at, so whether another save came at the same moment is not known: describe the lesson before changing it again.`;
      case 'twin':
        return `Another lesson called ${name} was made in the folder at the same moment as this one. Both are kept, each with its own id: list_lessons gives both.`;
      case 'twinNotFoundOut':
        return `It could not be found out whether another lesson called ${name} was made in the folder at the same moment as this one. list_lessons gives every lesson there is.`;
      case 'noId':
        return `${name} was made, but Google Drive did not say its id: list_lessons gives it.`;
    }
  });
  return [...first, ...words].filter((each) => each !== '').join(' ');
}

/**
 * Whether the change log has a line for it, and how it is marked: a line
 * for a lesson changed, and one marked as not known for a lesson that may
 * have been, as the log is the owner's record of what the server may have
 * done to their lessons; none for one that was not changed.
 */
export function loggedAs(outcome: Outcome): 'changed' | 'not known' | null {
  return outcome.changed === 'yes' ? 'changed' : outcome.changed === 'not known' ? 'not known' : null;
}

/**
 * What the tools do with what came of a saving: log it as `loggedAs` says,
 * with `log`, and give back what the caller is to be told, or throw the
 * refusal for one not saved or not known, logged first. A change saved that
 * could not be logged is still saved: the log's fault is given back beside it.
 */
export async function settle(saving: Saving, outcome: Outcome, log: (saved: 'not known' | null) => Promise<void>): Promise<{ saved: ReturnType<typeof asTold>; unlogged: unknown }> {
  const logged = loggedAs(outcome);
  let unlogged: unknown = null;
  if (logged !== null) {
    try {
      await log(logged === 'not known' ? 'not known' : null);
    } catch (error) {
      unlogged = error;
    }
  }
  if (outcome.changed !== 'yes' && unlogged !== null) {
    throw new Unavailable(wordsOf(saving, outcome), `${outcome.detail}; and it could not be logged: ${inALine(unlogged)}`);
  }
  return { saved: asTold(saving, outcome), unlogged };
}

/** What the caller is given of a lesson saved: or, for one not saved or not known, the refusal. */
export function asTold(saving: Saving, outcome: Outcome): { id: string | null; name: string; revision: string; note?: string } {
  if (outcome.changed !== 'yes' || outcome.revision === null) throw new Unavailable(wordsOf(saving, outcome), outcome.detail);
  const note = wordsOf(saving, outcome);
  return { id: outcome.id, name: outcome.name, revision: outcome.revision, ...(note ? { note } : {}) };
}
