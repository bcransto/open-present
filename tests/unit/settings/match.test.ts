import { describe, expect, it } from 'vitest';
import { CLOCK_LEEWAY, matchWay } from '../../../src/settings/match';

const at = (time: string): number => Date.parse(time);
const NOW = at('2026-12-23T12:00:00Z');
/** Both clocks the same, as on a Mac whose clock is right. */
const clocks = { here: NOW, there: NOW };
const large = { 'eraser.size': 24 };
const wide = { 'text.newBoxWidth': 1 };

describe('matching this Mac’s settings with those kept in a second place', () => {
  it('does nothing when the two hold the same, whenever each was changed', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, { kept: large, changed: at('2026-12-01T10:00:00Z'), savedAt: null }, clocks)).toEqual({ way: 'same' });
    expect(matchWay({ kept: {}, changed: null }, { kept: {}, changed: null, savedAt: null }, clocks)).toEqual({ way: 'same' });
  });

  it('gives this Mac’s when nothing is kept there yet', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, null, clocks)).toEqual({ way: 'give', at: at('2026-12-23T10:00:00Z') });
    expect(matchWay({ kept: {}, changed: null }, null, clocks)).toEqual({ way: 'give', at: null });
  });

  it('takes the set changed last, as a whole, with when it was changed', () => {
    const there = { kept: wide, changed: at('2026-12-23T11:00:00Z'), savedAt: at('2026-12-23T11:00:05Z') };
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, there, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z') });
    expect(matchWay({ kept: large, changed: at('2026-12-23T11:30:00Z') }, there, clocks)).toEqual({ way: 'give', at: at('2026-12-23T11:30:00Z') });
  });

  it('takes what is kept there on a Mac that has never changed a setting, or whose settings were kept before the time was', () => {
    expect(matchWay({ kept: {}, changed: null }, { kept: wide, changed: at('2026-12-01T11:00:00Z'), savedAt: null }, clocks)).toEqual({ way: 'take', at: at('2026-12-01T11:00:00Z') });
    expect(matchWay({ kept: large, changed: null }, { kept: wide, changed: at('2026-12-01T11:00:00Z'), savedAt: null }, clocks)).toEqual({ way: 'take', at: at('2026-12-01T11:00:00Z') });
    expect(matchWay({ kept: large, changed: null }, { kept: wide, changed: null, savedAt: null }, clocks)).toEqual({ way: 'take', at: null });
  });

  it('gives this Mac’s over what is kept there that says nothing of when it was changed', () => {
    expect(matchWay({ kept: large, changed: at('2026-12-01T11:00:00Z') }, { kept: wide, changed: null, savedAt: at('2026-12-23T11:00:00Z') }, clocks)).toEqual({ way: 'give', at: at('2026-12-01T11:00:00Z') });
  });

  it('takes what is kept there when both say they were changed at the same moment, so that every Mac comes to the same', () => {
    const moment = at('2026-12-23T11:00:00Z');
    expect(matchWay({ kept: large, changed: moment }, { kept: wide, changed: moment, savedAt: null }, clocks)).toEqual({ way: 'take', at: moment });
  });

  it('counts what is kept there as changed no later than the place says it was put there, so that a Mac whose clock ran fast cannot make its settings win for ever', () => {
    // Written by a Mac whose clock was a day fast, and put there at 11:00 by the place's own clock.
    const there = { kept: wide, changed: at('2026-12-24T11:00:00Z'), savedAt: at('2026-12-23T11:00:00Z') };
    expect(matchWay({ kept: large, changed: at('2026-12-23T11:30:00Z') }, there, clocks)).toEqual({ way: 'give', at: at('2026-12-23T11:30:00Z') });
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:30:00Z') }, there, clocks)).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z') });
  });

  it('counts this Mac’s settings as changed no later than now, so that a time stamped while its clock ran fast is never put in the place', () => {
    // Changed when this Mac's clock was a day fast; the clock has been put right since.
    const here = { kept: large, changed: at('2026-12-24T10:00:00Z') };
    expect(matchWay(here, null, clocks)).toEqual({ way: 'give', at: NOW });
    expect(matchWay(here, { kept: wide, changed: at('2026-12-23T11:30:00Z'), savedAt: null }, clocks)).toEqual({ way: 'give', at: NOW });
  });

  it('neither takes nor gives while this Mac’s clock is off from the place’s by more than the leeway, and says by how much', () => {
    const there = { kept: wide, changed: at('2026-12-23T11:00:00Z'), savedAt: null };
    const here = { kept: large, changed: at('2026-12-23T10:00:00Z') };
    const fast = NOW + CLOCK_LEEWAY + 60_000;
    expect(matchWay(here, there, { here: fast, there: NOW })).toEqual({ way: 'clock', off: CLOCK_LEEWAY + 60_000 });
    expect(matchWay(here, null, { here: NOW - 3_600_000, there: NOW })).toEqual({ way: 'clock', off: -3_600_000 });
    expect(matchWay(here, there, { here: NOW + CLOCK_LEEWAY, there: NOW })).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z') });
    // The same either way, a clock that is off changes nothing.
    expect(matchWay(here, { ...there, kept: large }, { here: fast, there: NOW })).toEqual({ way: 'same' });
  });

  it('goes by this Mac’s clock alone when the place gives none of its own', () => {
    const there = { kept: wide, changed: at('2026-12-23T11:00:00Z'), savedAt: null };
    expect(matchWay({ kept: large, changed: at('2026-12-23T10:00:00Z') }, there, { here: NOW, there: null })).toEqual({ way: 'take', at: at('2026-12-23T11:00:00Z') });
  });
});
