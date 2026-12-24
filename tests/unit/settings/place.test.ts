import { describe, expect, it } from 'vitest';
import type { KeptSettings } from '../../../src/settings';
import { ERASER_SIZE, NEW_TEXT_BOX_WIDTH } from '../../../src/settings/core';
import { settingsFile } from '../../../src/settings/file';
import { matchWith, matchedIn } from '../../../src/settings/place';
import type { Matched, PlaceRead, PlaceWrite, SettingsPlace } from '../../../src/settings/place';

const SETTINGS = [NEW_TEXT_BOX_WIDTH, ERASER_SIZE];
const at = (time: string): number => Date.parse(time);
const NOW = at('2026-12-23T12:00:00Z');
const now = () => NOW;

/** A place that holds one file, or none, as Drive might, and writes down what it was asked. */
class Place implements SettingsPlace {
  readonly label = 'Somewhere';
  readonly about = 'In a file somewhere.';
  file: { text: string; revision: number; where: string } | null = null;
  gone: 'binned' | 'deleted' | null = null;
  note: string | null = null;
  clock: number | null = NOW;
  readonly asked: string[] = [];
  /** Answers to give in place of reading or writing, in turn. */
  readonly troubles: { read: Partial<PlaceRead>[]; write: Partial<PlaceWrite>[] } = { read: [], write: [] };
  /** Done to what it holds just after it is next read, as another Mac saving at that moment. */
  meanwhile: (() => void)[] = [];

  signedIn = () => true;
  signIn = async () => true;

  holding(kept: KeptSettings, changed?: number): this {
    this.file = { text: settingsFile(kept, changed), revision: 1, where: 'file-1' };
    return this;
  }

  async read(where: string | null): Promise<PlaceRead> {
    this.asked.push(`read ${where}`);
    const instead = this.troubles.read.shift();
    if (instead) return { now: this.clock, ...instead } as PlaceRead;
    const answer: PlaceRead = this.file
      ? { kind: 'found', text: this.file.text, where: this.file.where, revision: String(this.file.revision), savedAt: null, note: this.note, now: this.clock }
      : this.gone
        ? { kind: 'gone', why: this.gone, now: this.clock }
        : { kind: 'none', now: this.clock };
    this.meanwhile.shift()?.();
    return answer;
  }

  async write(text: string, over: { where: string; revision: string } | null): Promise<PlaceWrite> {
    this.asked.push(`write ${over ? `${over.where}@${over.revision}` : 'new'}`);
    const instead = this.troubles.write.shift();
    if (instead) return { now: this.clock, ...instead } as PlaceWrite;
    if (over ? this.file?.revision !== Number(over.revision) : this.file !== null) return { kind: 'moved-on', now: this.clock };
    this.file = { text, revision: (this.file?.revision ?? 0) + 1, where: this.file?.where ?? 'file-1' };
    return { kind: 'written', where: this.file.where, revision: String(this.file.revision), now: this.clock };
  }

  /** What it holds, as a settings file. */
  get held(): unknown {
    return this.file && JSON.parse(this.file.text);
  }
}

/** This Mac's settings. */
function mac(kept: KeptSettings, changed: number | null) {
  const here = {
    kept,
    changed,
    take(taken: KeptSettings, when: number | null) {
      here.kept = taken;
      here.changed = when;
    },
  };
  return here;
}

describe('matching with a place that holds nothing yet', () => {
  it('puts this Mac’s settings there, with when they were changed', async () => {
    const place = new Place();
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'matched', way: 'made', why: null, changed: at('2026-12-23T10:00:00Z'), base: { where: 'file-1', revision: '1', kept: { 'eraser.size': 24 } }, note: null, notTaken: [] });
    expect(place.held).toEqual({ openpresent: 'settings', version: 1, changed: '2026-12-23T10:00:00.000Z', settings: { 'eraser.size': 24 } });
  });

  it('puts them there saying nothing of when for a Mac that has never changed one, so that any Mac that has is the newer', async () => {
    const place = new Place();
    await matchWith(place, mac({}, null), SETTINGS, null, false, now);
    expect(place.held).toEqual({ openpresent: 'settings', version: 1, settings: {} });
  });

  it('begins again from what is there when another Mac made one meanwhile', async () => {
    const place = new Place();
    place.meanwhile.push(() => place.holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00Z')));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toMatchObject({ kind: 'matched', way: 'took' });
    expect(here.kept).toEqual({ 'text.newBoxWidth': 1 });
    expect(place.asked).toEqual(['read null', 'write new', 'read null']);
  });
});

describe('matching with a place that holds settings', () => {
  it('takes them, all of them, when they were changed later, names nobody here defines among them', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1, 'an-addon.thing': 'x' }, at('2026-12-23T11:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    const kept = { 'text.newBoxWidth': 1, 'an-addon.thing': 'x' };
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'matched', way: 'took', why: 'later', changed: at('2026-12-23T11:00:00Z'), base: { where: 'file-1', revision: '1', kept }, note: null, notTaken: [] });
    expect(here).toMatchObject({ kept, changed: at('2026-12-23T11:00:00Z') });
    expect(place.asked).toEqual(['read null']);
  });

  it('takes a value a setting may not have as its default, and names it', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 7 }, at('2026-12-23T11:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toMatchObject({ way: 'took', notTaken: [NEW_TEXT_BOX_WIDTH.label] });
    expect(here.kept).toEqual({});
  });

  it('takes such a value once: matched again, the two are the same', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 7 }, at('2026-12-23T11:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    const first = await matchWith(place, here, SETTINGS, null, false, now);
    const base = first.kind === 'matched' ? first.base : null;
    expect(await matchWith(place, here, SETTINGS, base, false, now)).toMatchObject({ kind: 'matched', way: 'same' });
    expect(place.asked).toEqual(['read null', 'read file-1']);
  });

  it('writes once, and then nothing, for a Mac that keeps a value a setting may no longer have: it is read here by the rule the file is read by', async () => {
    // As a Mac may keep from an older version, or for an add-on's setting that has since lost a choice.
    const stale = { 'eraser.size': 'retired', 'text.newBoxWidth': 1, 'an-addon.thing': 'x' };
    const place = new Place().holding({ 'eraser.size': 24 }, at('2026-12-23T09:00:00Z'));
    const here = mac(stale, at('2026-12-23T10:00:00Z'));
    let last = null;
    const ways: string[] = [];
    for (let times = 0; times < 4; times += 1) {
      const matched = await matchWith(place, here, SETTINGS, last, false, now);
      if (matched.kind !== 'matched') throw new Error(matched.kind);
      ways.push(matched.way);
      last = matched.base;
    }
    expect(ways).toEqual(['gave', 'same', 'same', 'same']);
    expect(place.asked.filter((asked) => asked.startsWith('write'))).toHaveLength(1);
    // What it gave is what it goes by: the stale value is its default, which is kept as nothing, and a name nobody
    // here defines travels as it is.
    expect((place.held as { settings: unknown }).settings).toEqual({ 'text.newBoxWidth': 1, 'an-addon.thing': 'x' });
    // What this Mac keeps is left as it was.
    expect(here.kept).toEqual(stale);
  });

  for (const [clock, said] of [
    ['right', 'with its clock right'],
    ['off', 'with its clock off, where no time could be gone by'],
  ] as const) {
    it(`takes another Mac’s change on a Mac that changed nothing but keeps a value a setting has since lost, ${said}: what was matched is read by the same rule`, async () => {
      // This Mac matched while 999 was a size the eraser could be, and has changed nothing since. It no longer is one.
      const stale = { 'eraser.size': 999 };
      const last = { where: 'file-1', revision: '1', kept: stale };
      // Another Mac has since put its own in the place, saying nothing of when, as one whose clock is off does.
      const place = new Place().holding({ 'text.newBoxWidth': 1 });
      place.file!.revision = 2;
      if (clock === 'off') place.clock = NOW - 60 * 60_000;
      const here = mac(stale, at('2026-12-23T10:00:00Z'));
      expect(await matchWith(place, here, SETTINGS, last, false, now)).toMatchObject({ kind: 'matched', way: 'took', why: 'changed' });
      expect(here.kept).toEqual({ 'text.newBoxWidth': 1 });
      expect(place.asked.filter((asked) => asked.startsWith('write'))).toEqual([]);
    });
  }

  it('makes a new file of what this Mac goes by, and then writes nothing, where it keeps such a value and the place holds none', async () => {
    const place = new Place();
    const here = mac({ 'eraser.size': 'retired', 'an-addon.thing': 'x' }, at('2026-12-23T10:00:00Z'));
    const made = await matchWith(place, here, SETTINGS, null, false, now);
    if (made.kind !== 'matched') throw new Error(made.kind);
    expect(made.base.kept).toEqual({ 'an-addon.thing': 'x' });
    expect(await matchWith(place, here, SETTINGS, made.base, false, now)).toMatchObject({ kind: 'matched', way: 'same' });
    expect(place.asked.filter((asked) => asked.startsWith('write'))).toHaveLength(1);
  });

  it('puts this Mac’s there over them when this Mac’s were changed later', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T09:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'matched', way: 'gave', why: 'later', changed: at('2026-12-23T10:00:00Z'), base: { where: 'file-1', revision: '2', kept: { 'eraser.size': 24 } }, note: null, notTaken: [] });
    expect(place.held).toMatchObject({ changed: '2026-12-23T10:00:00.000Z', settings: { 'eraser.size': 24 } });
    expect(place.asked).toEqual(['read null', 'write file-1@1']);
  });

  it('writes nothing when the two are the same', async () => {
    const place = new Place().holding({ 'eraser.size': 24 }, at('2026-12-23T09:00:00Z'));
    expect(await matchWith(place, mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z')), SETTINGS, null, false, now)).toMatchObject({ kind: 'matched', way: 'same' });
    expect(place.asked).toEqual(['read null']);
  });

  it('begins again when another Mac saved there between the reading and the writing, and so comes to the set changed last', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T09:00:00Z'));
    place.meanwhile.push(() => {
      place.file = { text: settingsFile({ 'text.newBoxWidth': 0.25 }, at('2026-12-23T11:00:00Z')), revision: 2, where: 'file-1' };
    });
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toMatchObject({ way: 'took', changed: at('2026-12-23T11:00:00Z') });
    expect(here.kept).toEqual({ 'text.newBoxWidth': 0.25 });
    expect(place.asked).toEqual(['read null', 'write file-1@1', 'read null']);
  });

  it('gives up, saying so, when another saved there each time it went to', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T09:00:00Z'));
    const bump = () => {
      place.file!.revision += 1;
    };
    place.meanwhile.push(bump, bump, bump);
    expect(await matchWith(place, mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z')), SETTINGS, null, false, now)).toEqual({ kind: 'busy' });
  });

  it('passes on what more the place says of what it holds', async () => {
    const place = new Place().holding({ 'eraser.size': 24 });
    place.note = 'There is another.';
    expect(await matchWith(place, mac({ 'eraser.size': 24 }, null), SETTINGS, null, false, now)).toMatchObject({ way: 'same', note: 'There is another.' });
  });
});

describe('matching with what was matched the last time remembered', () => {
  it('takes what the place holds when this Mac’s have not changed since, whatever this Mac’s time says', async () => {
    // As on a Mac whose clock ran fast when they were last changed here, and was put right since.
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00Z'));
    place.file!.revision = 2;
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T11:59:00Z'));
    const last = { where: 'file-1', revision: '1', kept: { 'eraser.size': 24 } };
    expect(await matchWith(place, here, SETTINGS, last, false, now)).toMatchObject({ kind: 'matched', way: 'took', why: 'changed', base: { revision: '2' } });
    expect(here.kept).toEqual({ 'text.newBoxWidth': 1 });
    expect(place.asked).toEqual(['read file-1']);
  });

  it('puts this Mac’s there when what the place holds has not changed since, whatever its time says', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    const last = { where: 'file-1', revision: '1', kept: { 'text.newBoxWidth': 1 } };
    expect(await matchWith(place, here, SETTINGS, last, false, now)).toMatchObject({ kind: 'matched', way: 'gave', why: 'changed', base: { revision: '2', kept: { 'eraser.size': 24 } } });
    expect(place.held).toMatchObject({ settings: { 'eraser.size': 24 } });
  });

  it('goes by the times when what was matched was another file', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00Z'));
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    const last = { where: 'file-0', revision: '1', kept: { 'text.newBoxWidth': 1 } };
    expect(await matchWith(place, here, SETTINGS, last, false, now)).toMatchObject({ kind: 'matched', way: 'took' });
  });
});

describe('matching that cannot be done', () => {
  it('takes nothing and writes nothing over a file there that is not a settings file this version reads', async () => {
    for (const text of ['{oops', JSON.stringify({ openpresent: 'settings', version: 2, settings: {} })]) {
      const place = new Place();
      place.file = { text, revision: 1, where: 'file-1' };
      const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
      expect(await matchWith(place, here, SETTINGS, null, true, now)).toMatchObject({ kind: 'unreadable' });
      expect(place.file.text).toBe(text);
      expect(here.kept).toEqual({ 'eraser.size': 24 });
    }
  });

  it('makes no new file in place of one in the bin or gone, unless the teacher asks', async () => {
    for (const why of ['binned', 'deleted'] as const) {
      const place = new Place();
      place.gone = why;
      expect(await matchWith(place, mac({ 'eraser.size': 24 }, NOW), SETTINGS, { where: 'file-1', revision: '1', kept: {} }, false, now)).toEqual({ kind: 'gone', why });
      expect(place.file).toBeNull();
      expect(await matchWith(place, mac({ 'eraser.size': 24 }, NOW), SETTINGS, { where: 'file-1', revision: '1', kept: {} }, true, now)).toMatchObject({ kind: 'matched', way: 'made' });
    }
  });

  it('neither takes nor writes while this Mac’s clock is off from the place’s', async () => {
    const place = new Place().holding({ 'text.newBoxWidth': 1 }, at('2026-12-23T11:00:00Z'));
    place.clock = NOW - 3_600_000;
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'clock', off: 3_600_000 });
    expect(here.kept).toEqual({ 'eraser.size': 24 });
    place.file = null;
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'clock', off: 3_600_000 });
    expect(place.file).toBeNull();
  });

  it('says when the sign-in has run out or the place said no, reading or writing', async () => {
    const place = new Place().holding({}, at('2026-12-23T09:00:00Z'));
    place.troubles.read.push({ kind: 'signed-out' }, { kind: 'failed', message: 'Google Drive could not be reached.' });
    place.troubles.write.push({ kind: 'signed-out' });
    const here = mac({ 'eraser.size': 24 }, at('2026-12-23T10:00:00Z'));
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'signed-out' });
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'failed', message: 'Google Drive could not be reached.' });
    expect(await matchWith(place, here, SETTINGS, null, false, now)).toEqual({ kind: 'signed-out' });
  });
});

describe('what came of matching, as remembered', () => {
  const base = { where: 'file-1', revision: 'r1', kept: { 'eraser.size': 24 } };
  const each: Matched[] = [
    { kind: 'matched', way: 'took', why: 'changed', changed: 5, base, note: 'There is another.', notTaken: ['Size of the eraser'] },
    { kind: 'matched', way: 'same', why: null, changed: null, base, note: null, notTaken: [] },
    { kind: 'signed-out' },
    { kind: 'failed', message: 'Google Drive could not be reached.' },
    { kind: 'gone', why: 'binned' },
    { kind: 'unreadable', refused: 'It is damaged.' },
    { kind: 'clock', off: 3_600_000 },
    { kind: 'clock', off: null },
    { kind: 'busy' },
  ];

  it('is read back as it was kept', () => {
    for (const matched of each) expect(matchedIn(JSON.parse(JSON.stringify(matched)))).toEqual(matched);
  });

  it('is nothing known when any part of it is not what it would be', () => {
    const [took] = each;
    for (const damaged of [
      null,
      'matched',
      { kind: 'matched' },
      { ...took, way: 'kept' },
      { ...took, why: 'none' },
      { ...took, changed: '5' },
      { ...took, base: { where: 'file-1' } },
      { ...took, note: 7 },
      { ...took, notTaken: 'Size of the eraser' },
      { ...took, notTaken: [7] },
      { kind: 'failed' },
      { kind: 'gone', why: 'lost' },
      { kind: 'unreadable' },
      { kind: 'clock', off: 'ahead' },
      { kind: 'other' },
    ]) {
      expect(matchedIn(damaged), JSON.stringify(damaged)).toBeNull();
    }
  });
});
