/**
 * The rule of saving: what is written where, and what the window then says, for every order in which a
 * teacher can press Save and the saves can end.
 *
 * It is one rule in one place, and it is pure. It reaches no screen, no disk and no add-on: it is told what
 * happened, as an event, and answers with what is to be done, as a list. Whatever carries those out (the
 * session, the File menu, an add-on) decides nothing about saving for itself. So the rule can be played, in
 * a test, through many thousands of orders of events that could never be arranged by hand.
 *
 * A lesson and a place are whatever the caller says they are: they are only ever compared. A place is a file
 * on this Mac, or somewhere an add-on keeps lessons. The caller must give one place one key however it was
 * reached (P7). A point is where a lesson stands among its changes.
 *
 * WHERE A PRESS SAVES TO. Save As, and an add-on's way of saving to a new place: where the teacher then
 * chooses, or has chosen: a new lesson that is begun in a place of an add-on's is a press of that kind whose
 * place is known as it is made. Save: where the lesson is kept. Save on a lesson that is kept nowhere: the
 * lesson may be on its way to a place already, which is one that a press for this lesson chose, whose place is
 * known, and whose save has not ended. This Save goes to that place, the latest pressed if there are several,
 * and asks nothing. If the lesson is on its way nowhere, this Save asks where, as a choice of its own. That is
 * so even while an earlier question of where to save has had no answer: each such press asks for itself, each
 * answer is made, and the lesson is kept as P5 says.
 *
 * THE CONTRACT. These hold after every event, in every order of events.
 *
 * P1. No place ever ends holding a lesson other than one that Save was pressed for on it.
 *
 * P2. Writes to one place never overlap, whichever lessons they are of. Each write is of the lesson as it
 *     stands when the write begins, and a press is only ever in a write that begins after the press, and
 *     after its place was chosen. Of two writes to one place, the one begun later is the one the place ends
 *     holding. That last is so of a place that does one thing at a time, as a file on this Mac does. It is
 *     ASSUMED of any other: a write that is reported as ended does not land later, after the next has begun.
 *     Whatever makes the writes must see to that as far as it can, and where it cannot be certain, as of a
 *     request to an add-on's place that was broken off, must find out before the next write whether the place
 *     holds something this window did not last send.
 *
 * P3. Nothing is written unasked. Every write is made because Save, Save As or Save to a new place was
 *     pressed for that lesson and that place, after the write before it to that place was begun. Beginning a
 *     new lesson in a place is such a press: the teacher asked for it there.
 *
 * P4. A press is never without effect and without a word. It is made; or it is joined to a write to the same
 *     place that begins after it, which carries everything it would have; or the teacher is told it was not
 *     made. Three things are not such a press. One for a lesson that the teacher has since put out of the
 *     window: that lesson was let go. One whose choosing of a place the teacher closed without choosing. And
 *     a Save of the lesson where it was kept, or into a place it was on its way to, that is still waiting
 *     when the lesson is by then kept somewhere else, or nowhere. That is so when a choice of another place
 *     has worked meanwhile, whenever that choice was pressed: whatever the Save would have written that the
 *     new place lacks still shows as not saved. It is so when the place the Save was on its way to could not
 *     be had, which the teacher was told. And it is so when the add-on that kept the lesson in that place was
 *     turned off, and keeps it no longer: the lesson is then kept nowhere and marked as not saved, and the
 *     next Save asks where. Telling the teacher so is the add-on's to do, as it is the add-on that knows why:
 *     this rule says nothing of it. If a choice of another place fails or is closed, the lesson is still
 *     kept where it was, and the Save that waits there is made.
 *
 * P5. A lesson is put somewhere otherwise than by a save when it is opened, in the place it is opened from or
 *     in none; when the add-on that kept it is turned off, which leaves it kept nowhere; and when an add-on
 *     takes it up. None of these is a choice of the teacher's, and none undoes one. Where the lesson is kept
 *     is the place of the latest pressed choice whose save has worked since the lesson was last so put,
 *     whenever that choice was pressed; with no such choice, it is where it was put. A choice whose save is
 *     still under way has not moved the lesson yet. One that finishes late never undoes a choice pressed
 *     after it. A save that fails leaves the lesson kept where it was. The lesson is called by its name in
 *     the place it is kept in, from when it is kept there and not before. The lesson is marked as saved only
 *     when, as far as this window knows, the last write that worked to the place it is kept in was of this
 *     lesson at the point it is at now, or it was opened from there so, and it is then always so marked. So a
 *     lesson that is kept nowhere is not marked as saved, whatever the place it was in holds. The one
 *     exception is a new lesson that nothing has been done to, which is.
 *
 * P6. A notice that a save failed is so when it is shown. It is taken away when a save of that lesson to that
 *     place works, when a save of that lesson to any other place, pressed after the notice was shown, works,
 *     and when that lesson leaves the window. A save that could not even be asked for, as when the Save
 *     window cannot be shown, is told in the same way, as a save that failed of no place.
 *     Words on where the lesson is kept, or on what Save will do with it, say one of five things: that it
 *     is kept in a place and saved there as it stands; that it is kept nowhere, so that Save will ask
 *     where; that it is not kept in a place; that it is kept in a place and has not been saved there since
 *     they were said, so that Save will write it there; or that it is kept in a place which holds it as it
 *     was, and has been changed since. Whoever says them says which (`OfKeeping`).
 *     Such words show while they are so, and go exactly when they are so no longer. Said when they are not
 *     so, they are not shown, and what was showing is left. Nothing else takes them away but other words
 *     taking their place, the teacher dismissing them, and the lesson leaving the window: no save that
 *     leaves them so, and no change to the lesson that leaves them so. Once gone they are not said again
 *     by this rule, though they come to be so again: the teacher has what the window itself shows, the
 *     lesson's name and whether it is saved. What makes each not so:
 *     that it is saved in a place: its being kept otherwise; a change to it, or the undoing of one, that
 *     leaves it other than the place holds; and a write to that place that works and is not of the lesson
 *     as it then stands.
 *     That it is kept nowhere and Save will ask where: its being kept somewhere; and its being on its way
 *     to a place (WHERE A PRESS SAVES TO), since Save would then go there and ask nothing. If that save
 *     then fails, the notice that it failed is what the teacher is told.
 *     That it is not kept in a place: its coming to be kept there.
 *     That it has not been saved in a place since: its being kept otherwise; and a write of it to that
 *     place that works.
 *     That it has been changed since the place was written: its being kept otherwise; and the place
 *     holding it as it stands, by a save, or by the changes being undone.
 *     When a save was pressed has no part in any of this.
 *     Words reach the notice bar only through this rule, and it is told them in four ways, each with what
 *     takes them away: as words said (`told`), which must come with what they say of where the lesson is
 *     kept, or that they say nothing of it; as a write that failed, which is a notice that a save failed
 *     unless it comes with what its words say of where the lesson is kept; as a place that could not be
 *     asked for; and as a write that is taking long. Whether words that are said to say nothing of it do
 *     say nothing is not this rule's to know.
 *     Words can also be said to be so only while whoever said them is there, as an add-on's that name its
 *     own menu, or say that it is doing something. They are taken away when that one says it is there no
 *     longer, whatever else they say. A notice that a save failed is not of this kind, since that it failed
 *     is so whoever is there; but what it tells the teacher to do can be in that menu. Then only that is
 *     taken away, and what they can do instead is said in its place.
 *
 * P7. One place reached twice is one place. That is the caller's to make so, by the key it gives: a file on
 *     this Mac by asking the browser whether two handles are one file, an add-on's place by whatever names it
 *     there.
 *
 * P8. Nothing waits for ever, GIVEN the rule's one assumption: every write it asks for is reported as ended,
 *     worked or failed. Whatever makes the writes must see to that, with a time limit on anything that could
 *     hang. A write to a file on this Mac is the one thing given no limit, since one that was given up could
 *     still land. Instead, whatever makes a write may say that it is taking long (`slow`). The teacher is
 *     then told so, with what they can do meanwhile, until that write ends. Its turn is held all the while.
 *     A notice that a save failed is not given up for this one: it stays. And when other words take the
 *     place of a notice that a write is taking long, that is not forgotten. The teacher is told that the
 *     write is taking long once whatever is showing has gone or been dismissed, if the write has still not
 *     ended: of several such writes, the one begun last, and then the next. Only the teacher dismissing
 *     the notice of a write that is taking long ends the telling of it before the write ends. A press
 *     whose place is still being chosen holds nothing up, and no other press waits on its answer: a question
 *     of where to save that is never answered loses that one press, which the teacher can see is still being
 *     asked, and no other.
 */

/** Which press of Save this was, among all those in this window: a later press has a greater number. */
export type PressNumber = number;
/** Which write this was, among all those this window has asked for. */
export type WriteNumber = number;

/**
 * What words for the teacher say of where the lesson is kept, or of what Save will do with it (P6). `kept`:
 * that it is kept in this place and saved there as it stands, or with `null` that it is kept nowhere, so that
 * Save will ask where. `notKept`: that it is not kept in this place. `notSavedIn`: that it is kept in this
 * place and has not been saved there since the words were said, so that Save will write it there.
 * `changedSince`: that it is kept in this place, which holds it as it was, and has been changed since. Each
 * shows while it is so, and is taken away when it is so no longer.
 */
export type OfKeeping<Place> = { kept: Place | null } | { notKept: Place } | { notSavedIn: Place } | { changedSince: Place };

/** What words for the teacher are said to be of when they say nothing of where the lesson is kept, or of what Save will do with it. */
export const NOT_OF_KEEPING = 'not of keeping';

/**
 * Words for the teacher of a save that failed: what happened, and what they can do about it with the lesson.
 * `by` is for advice that is of use only while whoever gives it is there: that one, as it will be named when it
 * goes, and `onceGone` is what the teacher can do then.
 */
interface Failure {
  message: string;
  advice?: string;
  by?: unknown;
  onceGone?: string;
}

/**
 * How a write ended. It worked: a place that did not exist until the write made it is then known by `as`. Or
 * it failed, with words for the teacher. Those are a notice that a save failed, unless they come with what
 * they say of where the lesson is kept (`of`), as of a file that was made and that the lesson is not kept in:
 * they are then words of that kind (P6).
 */
export type Ended<Place> = { worked: true; as?: Place } | ({ worked: false; of?: OfKeeping<Place> } & Failure);

/** Something that happened. `at` is where the lesson in the window stands among its changes at that moment. */
type Happened<Lesson, Place, Point> =
  /** Save was pressed, or Save As, or an add-on's way of saving to a new place of its own. */
  | { is: 'pressed'; what: 'save' | 'save-as' | 'save-new'; at: Point }
  /** The teacher chose where a press is to save. */
  | { is: 'chosen'; press: PressNumber; place: Place; at: Point }
  /**
   * A press is not to be made after all. Its choosing was closed; or it could not be done, and `message` says
   * so to the teacher, as of a save that failed.
   */
  | ({ is: 'not-chosen'; press: PressNumber } & Partial<Failure>)
  /**
   * A write has ended. It worked, or it failed with words for the teacher: what happened, and what they can
   * do about it with the lesson. A place that did not exist until the write made it is then known by `as`.
   */
  | { is: 'ended'; write: WriteNumber; how: Ended<Place>; at: Point }
  /**
   * A write is taking long, and has not ended. The words are for the teacher: what is happening, and what
   * they can do meanwhile with the lesson.
   */
  | { is: 'slow'; write: WriteNumber; message: string; advice?: string }
  /** Another lesson is in the window, kept in this place or nowhere. `saved` is the point it is saved as there, or `null` if it is not saved. */
  | { is: 'opened'; lesson: Lesson; kept: Place | null; at: Point; saved: { at: Point } | null }
  /** An add-on that kept the lesson in a place keeps it no longer, or takes up a lesson that says it is kept there. */
  | { is: 'let-go'; place: Place }
  | { is: 'taken-up'; place: Place }
  /**
   * The teacher was told something, which is said to be of where the lesson is kept, or not (P6). `by` is for
   * words that are so only while whoever said them is there: that one, as it will be named when it goes.
   */
  | { is: 'told'; text: string; of: OfKeeping<Place> | typeof NOT_OF_KEEPING; by?: unknown }
  /** Whoever said words that are so only while it is there is there no longer, as an add-on that was turned off. */
  | { is: 'sayer-gone'; by: unknown }
  /** The lesson in the window was changed, or a change to it was undone. */
  | { is: 'changed'; at: Point }
  | { is: 'dismissed' };

/** What is to be done about something that happened. */
export type ToDo<Lesson, Place, Point> =
  /**
   * Ask the teacher where a press is to save, and answer with `chosen` or `not-chosen`. For Save on a lesson
   * that is kept nowhere it is `anywhere`: the app's Save window, or an add-on that keeps new lessons.
   */
  | { do: 'ask'; press: PressNumber; how: 'anywhere' | 'save-as' | 'save-new' }
  /** Write the lesson that is in the window now to a place, and answer with `ended`. */
  | { do: 'write'; write: WriteNumber; place: Place; lesson: Lesson }
  /** The lesson in the window is kept in this place, under its name there, and is saved as it stood at this point. */
  | { do: 'saved'; place: Place; at: Point }
  /** The place the lesson is kept in holds something else now, so the lesson is not saved. */
  | { do: 'unsaved' }
  /** Show these words, or with `null` none. */
  | { do: 'notice'; text: string | null }
  /** Store the window's lesson in the browser now: what is stored of where it is kept, or whether it is saved, has changed. */
  | { do: 'store' };

interface Press<Lesson, Place> {
  readonly number: PressNumber;
  readonly lesson: Lesson;
  /** Whether it chose where the lesson is to be kept, or was a Save of the lesson where it was. */
  readonly chooses: boolean;
  /** Where it saves to, once that is known. */
  place: Place | null;
  /** The number of the latest press that was joined to it, which is its own if none was: its write is that press's too. */
  joinedBy: PressNumber;
  /** True once the write it is in has begun, or it has been dropped. */
  over: boolean;
}

interface Write<Lesson, Place, Point> {
  readonly number: WriteNumber;
  readonly place: Place;
  readonly lesson: Lesson;
  readonly at: Point;
  readonly presses: readonly Press<Lesson, Place>[];
}

/** The saves to one place: the write under way, and the presses that wait for it to end. */
interface Turns<Lesson, Place, Point> {
  writing: Write<Lesson, Place, Point> | null;
  waiting: Press<Lesson, Place>[];
}

export class Saving<Lesson, Place, Point> {
  #lesson: Lesson;
  #kept: Place | null;
  /**
   * The number of the press whose save put the lesson where it is kept, or 0 if no save did: it was opened
   * there, or an add-on let it go or took it up. A choice that works moves the lesson only if it was pressed
   * after this one. Being let go or taken up is no choice of the teacher's, so any choice that works after it
   * moves the lesson, whenever it was pressed.
   */
  #keptSince: PressNumber = 0;
  #presses: PressNumber = 0;
  #writes: WriteNumber = 0;
  readonly #turns = new Map<Place, Turns<Lesson, Place, Point>>();
  /** What each place holds, as far as this window knows: the last write to it that worked. */
  readonly #holds = new Map<Place, { lesson: Lesson; at: Point }>();
  /** The presses whose place the teacher has been asked for, and has not yet said. */
  #asked: Press<Lesson, Place>[] = [];
  /**
   * The writes under way that are taking long and that the teacher is not being told of: said to be so while a
   * notice that a save failed was showing, or told and then given up for other words. Each is with the words
   * there are for the teacher, and is told once nothing else is being said (P8).
   */
  readonly #unsaid = new Map<WriteNumber, Long<Lesson, Place, Point>>();
  /**
   * What the teacher is told, and what takes it away: a save that works, of the kind `failed` says; the end of
   * the write that `slow` says is taking long; or for words that say where the lesson is kept (`says`), their
   * being so no longer. `savedSince` is true of words that the lesson has not been saved in a place once a
   * write of it there has worked. Words that are so only while whoever said them is there (`by`) are taken
   * away when that one goes, but for those that a save failed, whose text is then `failed.onceGone`. `after`
   * is the number of the latest press made when the words were said: a press of a greater number was made
   * after them.
   */
  #notice: Notice<Lesson, Place, Point> | null = null;
  /** Where the lesson in the window stands among its changes. */
  #at: Point;
  /** The point the lesson is saved as in the place it is kept in, as the window is told (`saved`, `unsaved`), or `null` if it is not saved. */
  #saved: { at: Point } | null;

  /**
   * @param lesson the lesson in the window, kept in this place or nowhere
   * @param at where it stands among its changes
   * @param saved the point it is saved as in the place it is kept in, or `null` if it is not saved
   */
  constructor(lesson: Lesson, kept: Place | null, at: Point, saved: { at: Point } | null) {
    this.#lesson = lesson;
    this.#kept = kept;
    this.#at = at;
    this.#saved = saved;
  }

  /** Takes in something that happened, and says what is to be done about it, in order. */
  on(happened: Happened<Lesson, Place, Point>): ToDo<Lesson, Place, Point>[] {
    if ('at' in happened) this.#at = happened.at;
    const todo = this.#about(happened);
    for (const each of todo) {
      if (each.do === 'saved') this.#saved = { at: each.at };
      else if (each.do === 'unsaved') this.#saved = null;
    }
    // P6: words on where the lesson is kept go exactly when they are so no longer, whatever it was that made them so.
    const said = this.#notice;
    if (!said?.says || this.#so(said.says, said.savedSince === true)) return todo;
    // Before a write: whoever makes the place may say that it is being made as the write begins, and those words stay.
    const begins = todo.filter((each) => each.do === 'write');
    return [...todo.filter((each) => each.do !== 'write'), ...this.#say(null), ...begins];
  }

  /** Takes in something that happened, and says what is to be done about it, in order. */
  #about(happened: Happened<Lesson, Place, Point>): ToDo<Lesson, Place, Point>[] {
    switch (happened.is) {
      case 'pressed':
        return this.#pressed(happened.what, happened.at);
      case 'chosen': {
        const press = this.#taken(happened.press);
        // A press for a lesson that has left the window takes its turn like any other, and is dropped as its turn comes.
        return press ? this.#queue(happened.place, press, happened.at) : [];
      }
      case 'not-chosen': {
        const press = this.#taken(happened.press);
        const { message } = happened;
        if (!press || message === undefined) return [];
        // It is a save that failed, of no place yet: so until a save of that lesson, pressed after this, works.
        return this.#failed(press.lesson, null, { ...happened, message });
      }
      case 'ended':
        return this.#ended(happened.write, happened.how, happened.at);
      case 'slow': {
        const write = this.#underWay(happened.write)?.writing;
        if (!write) return [];
        // A notice that a save failed is so until a save makes it untrue (P6). It is not given up for this, which is said once it has gone.
        if (this.#notice?.failed) {
          this.#unsaid.set(write.number, { write, message: happened.message, advice: happened.advice });
          return [];
        }
        return this.#sayLong({ write, message: happened.message, advice: happened.advice });
      }
      case 'opened':
        this.#lesson = happened.lesson;
        this.#kept = happened.kept;
        this.#saved = happened.saved;
        // Whatever was said was said of the lesson that has left.
        return this.#say(null);
      case 'let-go':
        if (this.#kept !== happened.place) return [];
        this.#kept = null;
        this.#keptSince = 0;
        // Kept nowhere, it is not saved, whatever the place it was in holds.
        return [{ do: 'unsaved' }, { do: 'store' }];
      case 'taken-up': {
        this.#kept = happened.place;
        this.#keptSince = 0;
        // Let go, the lesson was marked as not saved. If the last write this window made to the place was of this
        // lesson, whether before it was let go or since, what the place holds is what the lesson is saved as.
        const held = this.#holds.get(happened.place);
        const saved: ToDo<Lesson, Place, Point>[] = held?.lesson === this.#lesson ? [{ do: 'saved', place: happened.place, at: held.at }, { do: 'store' }] : [];
        return saved;
      }
      case 'told': {
        const says = happened.of === NOT_OF_KEEPING ? undefined : happened.of;
        // P6: said when they are not so, they are not shown, and what was showing is left.
        if (says && !this.#so(says, false)) return [];
        return this.#show({ text: happened.text, after: this.#presses, by: happened.by, says });
      }
      case 'sayer-gone':
        if (this.#notice?.by === undefined || this.#notice.by !== happened.by) return [];
        // That a save failed is so still. What the teacher was told to do is what goes.
        return this.#notice.failed ? this.#show({ ...this.#notice, text: this.#notice.failed.onceGone, by: undefined }) : this.#say(null);
      case 'changed':
        return [];
      case 'dismissed':
        return this.#say(null);
    }
  }

  #pressed(what: 'save' | 'save-as' | 'save-new', at: Point): ToDo<Lesson, Place, Point>[] {
    this.#presses += 1;
    const press: Press<Lesson, Place> = { number: this.#presses, lesson: this.#lesson, chooses: what !== 'save' || this.#kept === null, place: null, joinedBy: this.#presses, over: false };
    if (what !== 'save') return this.#ask(press, what);
    if (this.#kept !== null) return this.#queue(this.#kept, press, at);
    // Kept nowhere yet. If the lesson is already on its way to a place the teacher chose, that is where this
    // Save goes too: it is not asked for a second place. The latest such choice is the one that will stand.
    const onItsWay = this.#onItsWay().at(-1);
    // A question of where to save that has had no answer is no such place, and may never have one. This Save
    // is not left to wait on it: it asks for itself.
    if (!onItsWay) return this.#ask(press, 'anywhere');
    // A choice whose write has not begun will write the lesson as it is when it does: this press is in that write.
    if (!onItsWay.over) {
      onItsWay.joinedBy = press.number;
      return [];
    }
    return this.#queue(onItsWay.place!, { ...press, chooses: false }, at);
  }

  /** The choices of a place, for the lesson in the window, whose place is known and whose save has not ended: earliest pressed first. */
  #onItsWay(): Press<Lesson, Place>[] {
    const all = [...this.#turns.values()].flatMap(({ writing, waiting }) => [...(writing?.presses ?? []), ...waiting]);
    return all.filter((press) => press.chooses && press.lesson === this.#lesson).sort((a, b) => a.number - b.number);
  }

  #ask(press: Press<Lesson, Place>, how: 'anywhere' | 'save-as' | 'save-new'): ToDo<Lesson, Place, Point>[] {
    this.#asked.push(press);
    return [{ do: 'ask', press: press.number, how }];
  }

  /** Takes a press out of those whose place is being asked for, and gives it, or `null` if there is none of that number. */
  #taken(number: PressNumber): Press<Lesson, Place> | null {
    const press = this.#asked.find((each) => each.number === number) ?? null;
    this.#asked = this.#asked.filter((each) => each !== press);
    return press;
  }

  /** Has a press saved to a place: now, if no write is under way there, and else when that write has ended. */
  #queue(place: Place, press: Press<Lesson, Place>, at: Point): ToDo<Lesson, Place, Point>[] {
    press.place = place;
    const turns = this.#turns.get(place) ?? { writing: null, waiting: [] };
    this.#turns.set(place, turns);
    turns.waiting.push(press);
    return turns.writing ? [] : this.#next(place, at);
  }

  /**
   * Begins the one write that all the presses waiting at a place are for, if any of them is still wanted. A
   * press is wanted while its lesson is the one in the window, and, for a Save of the lesson where it was
   * kept, while the lesson is kept there.
   */
  #next(place: Place, at: Point): ToDo<Lesson, Place, Point>[] {
    const turns = this.#turns.get(place)!;
    const waited = turns.waiting;
    turns.waiting = [];
    for (const press of waited) press.over = true;
    const ofLesson = waited.filter((press) => press.lesson === this.#lesson);
    if (!ofLesson.some((press) => press.chooses || this.#kept === place)) return [];
    // One write is made for them all. It is of the lesson as it is now, so it is the write of every press for this lesson that waited here.
    this.#writes += 1;
    turns.writing = { number: this.#writes, place, lesson: this.#lesson, at, presses: ofLesson };
    return [{ do: 'write', write: this.#writes, place, lesson: this.#lesson }];
  }

  #ended(number: WriteNumber, how: Ended<Place>, at: Point): ToDo<Lesson, Place, Point>[] {
    const turns = this.#underWay(number);
    const write = turns?.writing;
    if (!turns || !write) return [];
    turns.writing = null;
    // It is taking long no longer.
    this.#unsaid.delete(number);
    const told = this.#notice?.slow?.write.number === number ? this.#say(null) : [];
    let place = write.place;
    if (how.worked && how.as !== undefined && how.as !== place) {
      // The place did not exist until this write made it. It is known by its own key from now on, and so are the presses that wait for it.
      this.#turns.delete(place);
      place = how.as;
      this.#turns.set(place, turns);
    }
    const todo = how.worked ? this.#worked(write, place) : this.#failed(write.lesson, write.place, how);
    return [...told, ...todo, ...this.#next(place, at)];
  }

  /** The turns of the place that a write is under way to, or `undefined` if no write of that number is under way. */
  #underWay(number: WriteNumber): Turns<Lesson, Place, Point> | undefined {
    return [...this.#turns.values()].find((each) => each.writing?.number === number);
  }

  #worked(write: Write<Lesson, Place, Point>, place: Place): ToDo<Lesson, Place, Point>[] {
    this.#holds.set(place, { lesson: write.lesson, at: write.at });
    const chose = Math.max(0, ...write.presses.filter((press) => press.chooses).map((press) => press.number));
    // The place the window's lesson is kept in has just been written with another lesson.
    if (write.lesson !== this.#lesson) return this.#kept === place ? [{ do: 'unsaved' }, { do: 'store' }] : [];
    const todo: ToDo<Lesson, Place, Point>[] = [];
    // The latest pressed choice that has worked is where the lesson is kept.
    if (chose > this.#keptSince) {
      this.#kept = place;
      this.#keptSince = chose;
    }
    if (this.#kept === place) todo.push({ do: 'saved', place, at: write.at });
    const said = this.#notice;
    const pressedAfter = said !== null && Math.max(...write.presses.map((press) => press.joinedBy)) > said.after;
    // A notice that a save failed is always of the lesson in the window, as this write is: it is shown only of that lesson, and goes as another is opened.
    if (said?.failed !== undefined && (said.failed.place === place || pressedAfter)) todo.push(...this.#say(null));
    // Words that the lesson has not been saved in this place are so no longer.
    if (said?.says && 'notSavedIn' in said.says && said.says.notSavedIn === place) said.savedSince = true;
    return [...todo, { do: 'store' }];
  }

  /**
   * Whether words on where the lesson is kept are so (P6).
   *
   * @param savedSince for words that the lesson has not been saved in a place: whether a write of it there has worked since they were said
   */
  #so(says: OfKeeping<Place>, savedSince: boolean): boolean {
    if ('notKept' in says) return this.#kept !== says.notKept;
    if ('notSavedIn' in says) return this.#kept === says.notSavedIn && !savedSince;
    if ('changedSince' in says) return this.#kept === says.changedSince && !this.#savedAsItStands();
    // Kept nowhere, and Save will ask where: not while the lesson is on its way to a place, which is where Save would then go.
    if (says.kept === null) return this.#kept === null && this.#onItsWay().length === 0;
    return this.#kept === says.kept && this.#savedAsItStands();
  }

  #savedAsItStands(): boolean {
    return this.#saved !== null && this.#saved.at === this.#at;
  }

  /** Says that a save of a lesson failed: to a place, or of none yet. */
  #failed(lesson: Lesson, place: Place | null, how: Failure & { of?: OfKeeping<Place> }): ToDo<Lesson, Place, Point>[] {
    // What the teacher can do about it is said only while that lesson is still the one in the window.
    if (lesson !== this.#lesson) return this.#say(how.message);
    const withAdvice = (advice?: string): string => (advice ? `${how.message} ${advice}` : how.message);
    // Words that say where the lesson is kept are of that kind, and stay while they are so. Any others are a notice that a save failed.
    const kind = how.of ? { says: how.of } : { failed: { place, onceGone: withAdvice(how.onceGone) } };
    return this.#show({ text: withAdvice(how.advice), after: this.#presses, by: how.by, ...kind });
  }

  /** Says that a write is taking long, with what the teacher can do meanwhile only while its lesson is still the one in the window. */
  #sayLong(long: Long<Lesson, Place, Point>): ToDo<Lesson, Place, Point>[] {
    const text = long.advice && long.write.lesson === this.#lesson ? `${long.message} ${long.advice}` : long.message;
    return this.#show({ text, after: this.#presses, slow: long });
  }

  /** Shows a notice in place of whatever is showing. P8: a write that was being said to be taking long, and has not ended, is not forgotten. */
  #show(notice: Notice<Lesson, Place, Point>): ToDo<Lesson, Place, Point>[] {
    const was = this.#notice?.slow;
    if (was && this.#underWay(was.write.number)) this.#unsaid.set(was.write.number, was);
    this.#notice = notice;
    return [{ do: 'notice', text: notice.text }];
  }

  /** Shows these words, or with `null` takes away what is showing: a write still taking long that the teacher is not being told of is then told (P8). */
  #say(text: string | null): ToDo<Lesson, Place, Point>[] {
    if (text !== null) return this.#show({ text, after: this.#presses });
    const showing = this.#notice !== null;
    // What is taken away is not kept for later, though it be of a write that is taking long: it has ended, or the teacher dismissed it.
    this.#notice = null;
    if (this.#unsaid.size > 0) {
      // The write begun last has the greatest number.
      const number = Math.max(...this.#unsaid.keys());
      const long = this.#unsaid.get(number)!;
      this.#unsaid.delete(number);
      return this.#sayLong(long);
    }
    return showing ? [{ do: 'notice', text: null }] : [];
  }
}

/** A write that is taking long, with the words there are for the teacher. */
interface Long<Lesson, Place, Point> {
  write: Write<Lesson, Place, Point>;
  message: string;
  advice?: string;
}

interface Notice<Lesson, Place, Point> {
  text: string;
  after: PressNumber;
  /** `onceGone`: what is said of it once whoever gave its advice is there no longer. */
  failed?: { place: Place | null; onceGone: string };
  slow?: Long<Lesson, Place, Point>;
  by?: unknown;
  says?: OfKeeping<Place>;
  savedSince?: boolean;
}
