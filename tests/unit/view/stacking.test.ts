import { describe, expect, it } from 'vitest';
import { HIGHEST_STACKING_NUMBER, stackingNumbers } from '../../../src/view/stacking';

/** `NEW` stands for something that has no number yet. */
const NEW = -1;

describe('stackingNumbers', () => {
  it('numbers a page drawn for the first time from 0, bottom first', () => {
    expect(stackingNumbers([NEW, NEW, NEW])).toEqual([0, 1, 2]);
    expect(stackingNumbers([])).toEqual([]);
  });

  it('leaves every number alone when nothing has moved', () => {
    expect(stackingNumbers([0, 1, 2])).toEqual([0, 1, 2]);
  });

  it('leaves the rest alone when something is taken away, wherever it was', () => {
    expect(stackingNumbers([0, 2, 3])).toEqual([0, 2, 3]);
    expect(stackingNumbers([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('gives something new on top the next number up, and leaves the rest alone', () => {
    expect(stackingNumbers([0, 2, 3, NEW])).toEqual([0, 2, 3, 4]);
    expect(stackingNumbers([0, 2, 3, NEW, NEW])).toEqual([0, 2, 3, 4, 5]);
  });

  it('fits something new into a gap where there is one', () => {
    expect(stackingNumbers([0, NEW, 2])).toEqual([0, 1, 2]);
    expect(stackingNumbers([NEW, 1, 5])).toEqual([0, 1, 5]);
  });

  it('numbers everything afresh when there is no room for something new', () => {
    expect(stackingNumbers([0, NEW, 1])).toEqual([0, 1, 2]);
    expect(stackingNumbers([0, NEW, NEW, 2, 7])).toEqual([0, 1, 2, 3, 4]);
  });

  it('numbers everything afresh when the order has changed', () => {
    expect(stackingNumbers([2, 0, 1])).toEqual([0, 1, 2]);
    expect(stackingNumbers([0, 3, 3])).toEqual([0, 1, 2]);
  });

  it('numbers everything afresh sooner than go past the highest number allowed', () => {
    expect(stackingNumbers([5, HIGHEST_STACKING_NUMBER, NEW])).toEqual([0, 1, 2]);
    expect(stackingNumbers([5, HIGHEST_STACKING_NUMBER - 1, NEW])).toEqual([5, HIGHEST_STACKING_NUMBER - 1, HIGHEST_STACKING_NUMBER]);
  });
});
