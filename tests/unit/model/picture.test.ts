import { describe, expect, it } from 'vitest';
import { PICTURE_MARGIN, pictureBox } from '../../../src/model';

/** Where a new picture goes on a page, and how big, worked out with no screen. */

const LETTER = [612, 792] as const;

describe('the size a new picture is given', () => {
  it('is its own, a pixel of its file to a point, when that fits on the page with room round it', () => {
    expect(pictureBox(LETTER, { width: 200, height: 150 })).toMatchObject({ width: 200, height: 150 });
    // The most that fits: half an inch clear on every side.
    expect(PICTURE_MARGIN).toBe(36);
    expect(pictureBox(LETTER, { width: 540, height: 720 })).toEqual({ x: 36, y: 36, width: 540, height: 720 });
  });

  it('is brought down in proportion, by whichever of its sides is too long, and never made bigger', () => {
    expect(pictureBox(LETTER, { width: 1080, height: 720 })).toMatchObject({ width: 540, height: 360 });
    expect(pictureBox(LETTER, { width: 400, height: 1440 })).toMatchObject({ width: 200, height: 720 });
    expect(pictureBox(LETTER, { width: 3840, height: 2160 })).toMatchObject({ width: 540, height: 303.75 });
    expect(pictureBox(LETTER, { width: 8, height: 8 })).toMatchObject({ width: 8, height: 8 });
  });

  it('is saved to a hundredth of a point', () => {
    expect(pictureBox(LETTER, { width: 1000, height: 333 })).toMatchObject({ width: 540, height: 179.82 });
  });

  it('leaves less room round it on a very small page, so that there is still a picture', () => {
    // A tenth of the page's shorter side.
    expect(pictureBox([72, 200], { width: 500, height: 500 })).toEqual({ x: 7.2, y: 71.2, width: 57.6, height: 57.6 });
  });

  it('is never less than a point across or down, however thin the picture', () => {
    expect(pictureBox(LETTER, { width: 4000, height: 2 })).toMatchObject({ width: 540, height: 1 });
  });
});

describe('the place a new picture is given', () => {
  it('is the middle of the page when no place is given', () => {
    expect(pictureBox(LETTER, { width: 200, height: 150 })).toEqual({ x: 206, y: 321, width: 200, height: 150 });
  });

  it('has its middle where it was dropped', () => {
    expect(pictureBox(LETTER, { width: 200, height: 150 }, [300.5, 400])).toEqual({ x: 200.5, y: 325, width: 200, height: 150 });
  });

  it('is moved by as little as keeps the whole of it on the page', () => {
    expect(pictureBox(LETTER, { width: 200, height: 150 }, [20, 780])).toEqual({ x: 0, y: 642, width: 200, height: 150 });
    expect(pictureBox(LETTER, { width: 200, height: 150 }, [900, -40])).toEqual({ x: 412, y: 0, width: 200, height: 150 });
  });
});
