import { describe, expect, it } from 'vitest';
import { CLOCK_LEEWAY, matchWay, matchingIn } from '../../../src/settings/match';
import type { Matching, There } from '../../../src/settings/match';

const at = (time: string): number => Date.parse(time);
const NOW = at('2026-12-23T12:00:00Z');
/** Both clocks the same, as on a Mac whose clock is right. */
const clocks = { here: NOW, there: NOW };
const large = { 'eraser.size': 24 };
const small = { 'eraser.size': 4 };
const wide = { 'text.newBoxWidth': 1 };
/** What the place holds, at its revision `r2` unless it says. */
const there = (kept: Record<string, unknown>, changed: number | null, more: Partial<There> = {}): There => ({ kept, changed, savedAt: null, revision: 'r2', ...more });
/** What both held when last matched: `large`, at the place's revision `r1`. */
const last: Matching = { where: 'file-1', revision: 'r1', kept: large };

describe('matching this Mac’s settings with those kept in a second place', () => {
  it('does nothing when the two hold the same, whenever each was changed', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, there(large, at('2026-12-01T10:00:00Z')), null, clocks)).toEqual({ way: 'same' });
    expect(matchWay({ kept: {}, changed: null }, there({}, null), last, clocks)).toEqual({ way: 'same' });
  });

  it('gives this Mac’s when nothing is kept there yet', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, null, null, clocks)).toEqual({ way: 'give', at: at('2026-12-23T10:00:00Z'), why: 'none' });
    expect(matchWay({ kept: {}, changed: null }, null, null, clocks)).toEqual({ way: 'give', at: null, why: 'none' });
  });
});

describe('matching, where this Mac remembers what both held when last matched', () => {
  it('takes what the place holds when only it has changed since, whatever the times say, so that a Mac that changed nothing never undoes another’s change', () => {
    // This Mac's time is later, as when its clock ran a few minutes fast when it was changed.
    const here = { kept: large, changed: at('2026-12-23T11:04:00Z') };
    expect(matchWay(here, there(small, at('2026-12-23T11:02:00Z'), { revision: 'r2' }), last, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:02:00Z'), why: 'changed' });
  });

  it('gives this Mac’s when only it has changed since, whatever the times say', () => {
    const here = { kept: small, changed: at('2026-12-23T09:00:00Z') };
    expect(matchWay(here, there(large, at('2026-12-23T11:00:00Z'), { revision: 'r1' }), last, clocks)).toEqual({ way: 'give', at: at('2026-12-23T09:00:00Z'), why: 'changed' });
  });

  it('asks no clock when only one side has changed, so a clock that is off stops nothing that is known', () => {
    const off = { here: NOW, there: NOW - 3_600_000 };
    expect(matchWay({ kept: large, changed: null }, there(small, null), last, off)).toEqual({ way: 'take', at: null, why: 'changed' });
    // Given with no time, as this Mac's clock is not to be trusted with one.
    expect(matchWay({ kept: small, changed: NOW }, there(large, null, { revision: 'r1' }), last, off)).toEqual({ way: 'give', at: null, why: 'changed' });
  });

  it('goes by the times when both have changed since, the later winning as a whole', () => {
    const here = { kept: small, changed: at('2026-12-23T11:30:00Z') };
    expect(matchWay(here, there(wide, at('2026-12-23T11:00:00Z')), last, clocks)).toEqual({ way: 'give', at: at('2026-12-23T11:30:00Z'), why: 'later' });
    expect(matchWay(here, there(wide, at('2026-12-23T11:45:00Z')), last, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:45:00Z'), why: 'later' });
  });
});

describe('matching by the times, where both changed or they were never matched', () => {
  it('takes the set changed last, as a whole, with when it was changed', () => {
    const held = there(wide, at('2026-12-23T11:00:00Z'), { savedAt: at('2026-12-23T11:00:05Z') });
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, held, null, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z'), why: 'later' });
    expect(matchWay({ kept: large, changed: at('2026-12-23T11:30:00Z') }, held, null, clocks)).toEqual({ way: 'give', at: at('2026-12-23T11:30:00Z'), why: 'later' });
  });

  it('takes what is kept there on a Mac whose settings say nothing of when they were changed', () => {
    expect(matchWay({ kept: {}, changed: null }, there(wide, at('2026-12-01T11:00:00Z')), null, clocks)).toEqual({ way: 'take', at: at('2026-12-01T11:00:00Z'), why: 'untimed' });
    expect(matchWay({ kept: large, changed: null }, there(wide, null), null, clocks)).toEqual({ way: 'take', at: null, why: 'untimed' });
  });

  it('gives this Mac’s over what is kept there that says nothing of when it was changed', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-01T11:00:00Z') }, there(wide, null), null, clocks)).toEqual({ way: 'give', at: at('2026-12-01T11:00:00Z'), why: 'untimed' });
  });

  it('takes what is kept there when both say they were changed at the same moment, so that every Mac comes to the same', () => {
    const moment = at('2026-12-23T11:00:00Z');
    expect(matchWay({ kept: large, changed: moment }, there(wide, moment), null, clocks)).toEqual({ way: 'take', at: moment, why: 'later' });
  });

  it('counts what is kept there as changed no later than the place says it was put there', () => {
    // Written by a Mac whose clock was a day fast, and put there at 11:00 by the place's own clock.
    const held = there(wide, at('2026-12-24T11:00:00Z'), { savedAt: at('2026-12-23T11:00:00Z') });
    expect(matchWay({ kept: large, changed: at('2026-12-23T11:30:00Z') }, held, null, clocks)).toMatchObject({ way: 'give' });
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:30:00Z') }, held, null, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z'), why: 'later' });
  });

  it('counts this Mac’s as changed no later than now, so that a time stamped while its clock ran fast is never put in the place', () => {
    const here = { kept: large, changed: at('2026-12-24T10:00:00Z') };
    expect(matchWay(here, null, null, clocks)).toEqual({ way: 'give', at: NOW, why: 'none' });
    expect(matchWay(here, there(wide, at('2026-12-23T11:30:00Z')), null, clocks)).toEqual({ way: 'give', at: NOW, why: 'later' });
  });

  it('neither takes nor gives while this Mac’s clock is off from the place’s by more than the leeway, and says by how much', () => {
    const held = there(wide, at('2026-12-23T11:00:00Z'));
    const here = { kept: large, changed: at('2026-12-23T10:00:00Z') };
    const fast = NOW + CLOCK_LEEWAY + 60_000;
    expect(matchWay(here, held, null, { here: fast, there: NOW })).toEqual({ way: 'clock', off: CLOCK_LEEWAY + 60_000 });
    expect(matchWay(here, null, null, { here: NOW - 3_600_000, there: NOW })).toEqual({ way: 'clock', off: -3_600_000 });
    expect(matchWay(here, held, null, { here: NOW + CLOCK_LEEWAY, there: NOW })).toMatchObject({ way: 'take' });
    // The same either way, a clock that is off changes nothing.
    expect(matchWay(here, there(large, null), null, { here: fast, there: NOW })).toEqual({ way: 'same' });
  });

  it('neither takes nor gives by the times when the place gives no time of its own, as the clocks cannot be compared', () => {
    const noClock = { here: NOW, there: null };
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, there(wide, at('2026-12-23T11:00:00Z')), null, noClock)).toEqual({ way: 'clock', off: null });
    // What was last matched still says which side changed, and the place holding nothing is no matter of time.
    expect(matchWay({ kept: large, changed: NOW }, there(wide, null), last, noClock)).toMatchObject({ way: 'take' });
    expect(matchWay({ kept: large, changed: NOW }, null, null, noClock)).toMatchObject({ way: 'give' });
  });
});

describe('what was last matched, as remembered', () => {
  it('is read back as it was kept', () => {
    expect(matchingIn(JSON.parse(JSON.stringify(last)))).toEqual(last);
  });

  it('is nothing known when any part of it is not what it would be', () => {
    for (const damaged of [null, 'file-1', [], {}, { ...last, where: 3 }, { ...last, revision: null }, { ...last, kept: [] }, { ...last, kept: 'large' }, { where: 'file-1', revision: 'r1' }]) {
      expect(matchingIn(damaged)).toBeNull();
    }
  });
});

describe('a side that says nothing of when it was changed', () => {
  it('is the older whatever the clocks, as no time is compared', () => {
    const fast = { here: NOW, there: NOW - 3_600_000 };
    const none = { here: NOW, there: null };
    for (const each of [fast, none]) {
      expect(matchWay({ kept: large, changed: null }, there(wide, at('2026-12-23T11:00:00Z')), null, each)).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z'), why: 'untimed' });
      expect(matchWay({ kept: large, changed: at('2026-12-23T11:00:00Z') }, there(wide, null), null, each)).toMatchObject({ way: 'give', why: 'untimed' });
    }
  });

  it('is given no time from a clock that is off, or that cannot be checked, so that no other Mac compares with it', () => {
    const changed = at('2026-12-23T11:00:00Z');
    for (const each of [{ here: NOW, there: NOW - 3_600_000 }, { here: NOW, there: null }]) {
      expect(matchWay({ kept: large, changed }, there(wide, null), null, each)).toEqual({ way: 'give', at: null, why: 'untimed' });
      expect(matchWay({ kept: large, changed }, null, null, { here: NOW, there: null })).toEqual({ way: 'give', at: null, why: 'none' });
    }
    expect(matchWay({ kept: large, changed }, there(wide, null), null, clocks)).toEqual({ way: 'give', at: changed, why: 'untimed' });
  });
});
