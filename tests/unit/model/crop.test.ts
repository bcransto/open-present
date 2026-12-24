import { describe, expect, it } from 'vitest';
import type { Crop, ImageObject, LessonObject, Page } from '../../../src/format';
import { parseClip, serializeClip, serializeLesson } from '../../../src/format';
import { CROP_HANDLES, LessonDocument, blankLesson, boundsOf, cropDragged, cropHandleAt, cropOf, edit, pointInPicture, resizePatch, updateObject, wholePictureOf } from '../../../src/model';
import type { CropHandle, CropSides } from '../../../src/model';
import { turnedAbout } from '../../../src/model/geometry';
import { measureText, run } from '../../helpers/editing';

/** A picture 200 points by 150. Cropped, it is the box of what shows. */
const picture: ImageObject = { id: 'o1', type: 'image', layer: 'middle', z: 0, x: 240, y: 260, width: 200, height: 150, asset: 'assets/0a1b2c.png' };
const with_ = (fields: Partial<ImageObject>): ImageObject => ({ ...picture, ...fields });

/** A blank Letter page with one picture on it. */
function openWith(object: LessonObject = picture, size?: [width: number, height: number]) {
  const file = blankLesson();
  if (size) file.lesson.pages[0]!.size = size;
  file.lesson.pages[0]!.objects = [object];
  const doc = new LessonDocument(file);
  const page = (): Page => doc.lesson.pages[0]!;
  return { doc, page, now: () => page().objects[0] as ImageObject, text: () => serializeLesson(doc.lesson) };
}

/** The part that shows once a handle is dragged by an amount, across and down the picture's own frame. */
function pulled(object: LessonObject, handle: CropHandle, by: readonly [number, number]): CropSides {
  const whole = wholePictureOf(object)!;
  const [x, y] = cropHandleAt(whole.shows, handle);
  return cropDragged(whole, whole.shows, handle, [x + by[0], y + by[1]]);
}

/** Crops the one picture of a lesson by dragging a handle by an amount. */
function crop({ doc, page, now }: ReturnType<typeof openWith>, handle: CropHandle, by: readonly [number, number]): void {
  run(doc, edit.cropPicture(page(), now(), pulled(now(), handle, by), measureText));
}

/**
 * Where a place in the picture's file is drawn on the page, given as
 * fractions of the file's picture. Worked out from the fields alone, by the
 * order the format says they are applied in: cropped, mirrored, then turned.
 */
function drawnAt(object: ImageObject, [across, down]: readonly [number, number]): [number, number] {
  const shows = object.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  let [x, y] = [(across - shows.x) / shows.width, (down - shows.y) / shows.height];
  if (object.flipHorizontal) x = 1 - x;
  if (object.flipVertical) y = 1 - y;
  return turnedAbout([object.x + x * object.width, object.y + y * object.height], [object.x, object.y], object.rotation ?? 0);
}

/** How far apart two pictures draw their file: the furthest that any corner of it is from where the other has it, across or down. */
function apart(a: ImageObject, b: ImageObject): number {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  return Math.max(...corners.flatMap((corner) => [0, 1].map((axis) => Math.abs(drawnAt(a, corner)[axis]! - drawnAt(b, corner)[axis]!))));
}

/** Pictures of every sort a crop has to leave in place: each way round, turned, stretched, and cropped already. */
const SORTS: Array<[string, Partial<ImageObject>]> = [
  ['upright', {}],
  ['mirrored left to right', { flipHorizontal: true }],
  ['mirrored top to bottom', { flipVertical: true }],
  ['turned', { rotation: 30 }],
  ['turned by a quarter', { rotation: 90 }],
  ['turned and mirrored both ways', { rotation: 222.87, flipHorizontal: true, flipVertical: true }],
  ['stretched', { width: 271.13, height: 60.07 }],
  ['cropped already', { crop: { x: 0.25, y: 0.1, width: 0.5, height: 0.75 } }],
  ['cropped already, turned and mirrored', { crop: { x: 0.25, y: 0.1, width: 0.5, height: 0.75 }, rotation: 341.5, flipHorizontal: true }],
];

describe('cropping a picture', () => {
  it('saves the box of the part that shows, and which part of the file that is', () => {
    const lesson = openWith();
    crop(lesson, 'left', [50, 999]);
    expect(lesson.now()).toEqual(with_({ x: 290, width: 150, crop: { x: 0.25, y: 0, width: 0.75, height: 1 } }));
    crop(lesson, 'bottom-right', [-50, -30]);
    expect(lesson.now()).toEqual(with_({ x: 290, width: 100, height: 120, crop: { x: 0.25, y: 0, width: 0.5, height: 0.8 } }));
    expect(lesson.doc.undoLabel).toBe('Crop');
  });

  it('is of the picture as its file has it, whichever way round it is seen', () => {
    const across = openWith(with_({ flipHorizontal: true }));
    // What is seen on the left is on the right in the file.
    crop(across, 'left', [50, 0]);
    expect(across.now()).toMatchObject({ x: 290, y: 260, width: 150, height: 150, crop: { x: 0, y: 0, width: 0.75, height: 1 } });
    const down = openWith(with_({ flipVertical: true }));
    crop(down, 'bottom', [0, -30]);
    expect(down.now()).toMatchObject({ x: 240, y: 260, width: 200, height: 120, crop: { x: 0, y: 0.2, width: 1, height: 0.8 } });
  });

  it('leaves what still shows where it was and as big as it was, whichever handle is dragged and however the picture lies', () => {
    for (const [sort, fields] of SORTS) {
      for (const handle of CROP_HANDLES) {
        const lesson = openWith(with_(fields));
        const before = lesson.now();
        crop(lesson, handle, [handle.includes('left') ? 21.37 : -21.37, handle.includes('top') ? 13.31 : -13.31]);
        const after = lesson.now();
        // An upright picture is exactly where it was. A turned one's corner is put on the hundredths.
        // The whole of one that was cropped by hand, in a file, is put on the hundredths first.
        const allowed = (before.rotation ?? 0) % 90 === 0 && !before.crop ? 1e-9 : 0.0101;
        expect(apart(before, after), `${sort}, ${handle}`).toBeLessThan(allowed);
        for (const number of [after.x, after.y, after.width, after.height]) expect(number, `${sort}, ${handle}`).toBe(Math.round(number * 100) / 100);
      }
    }
  });

  it('puts the side that was dragged where the handle was left, for a turned picture too', () => {
    const turned = with_({ rotation: 30 });
    const whole = wholePictureOf(turned)!;
    // A place on the page the left handle is dragged to: 60 points along the picture's top edge from its corner, and 70 down.
    const to = turnedAbout([picture.x + 60, picture.y + 70], [picture.x, picture.y], 30);
    const shows = cropDragged(whole, whole.shows, 'left', pointInPicture(whole, to));
    expect(shows).toEqual({ left: 60, top: 0, right: 200, bottom: 150 });
    const lesson = openWith(turned);
    run(lesson.doc, edit.cropPicture(lesson.page(), turned, shows, measureText));
    const [x, y] = turnedAbout([picture.x + 60, picture.y], [picture.x, picture.y], 30);
    expect(lesson.now().x).toBeCloseTo(x, 2);
    expect(lesson.now().y).toBeCloseTo(y, 2);
  });

  it('changes nothing, and is no step, when the part that shows is left as it was', () => {
    for (const [sort, fields] of SORTS) {
      const { page, now } = openWith(with_(fields));
      expect(edit.cropPicture(page(), now(), wholePictureOf(now())!.shows, measureText), sort).toBeNull();
    }
  });

  it('changes only the numbers of the way it was cropped, so an old picture\'s other numbers stay as they were saved', () => {
    const lesson = openWith(with_({ y: 260.12345, height: 150.98765 }));
    crop(lesson, 'left', [50, 0]);
    expect(lesson.now()).toMatchObject({ x: 290, y: 260.12345, width: 150, height: 150.98765 });
  });

  it('is not done to a locked picture unless locks are ignored, nor to anything that is no picture', () => {
    const { page, now } = openWith(with_({ locked: true }));
    const shows = pulled(now(), 'left', [50, 0]);
    expect(edit.cropPicture(page(), now(), shows, measureText)).toBeNull();
    expect(edit.cropPicture(page(), now(), shows, measureText, 'ignored')).not.toBeNull();
    const shape = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 0, y: 0, width: 100, height: 50, fill: null, stroke: '#1c2530', strokeWidth: 1 } as LessonObject;
    expect(wholePictureOf(shape)).toBeNull();
    expect(edit.cropPicture(page(), shape, shows, measureText)).toBeNull();
    // A kind from a newer build that happens to carry a crop is not this build's to read.
    expect(cropOf({ ...shape, type: 'film', crop: { x: 0, y: 0, width: 0.5, height: 1 } } as LessonObject)).toBeNull();
  });

  it('leaves where it is a picture that hangs over the edge of the page, or is off it, whatever is cropped away', () => {
    const lesson = openWith(with_({ x: 590 }));
    crop(lesson, 'left', [100, 0]);
    expect(lesson.now()).toMatchObject({ x: 690, width: 100, crop: { x: 0.5, width: 0.5 } });
  });

  it('brings a picture back within reach of the page when the part of it that was within reach is cropped away', () => {
    // A page's width clear of the page is 1224 across: 24 points of it are short of that.
    const lesson = openWith(with_({ x: 1200 }));
    crop(lesson, 'left', [100, 0]);
    expect(lesson.now()).toMatchObject({ x: 1224, width: 100, crop: { x: 0.5, width: 0.5 } });
  });

  it('does not move a part that is all on the page, however thin it is and however near the edge', () => {
    // Flush with the right edge of the page, and then with the bottom: cropped to its last 5 points.
    for (const [fields, handle, by, left] of [
      [{ x: 412 }, 'left', [195, 0], { x: 607, width: 5 }],
      [{ y: 642 }, 'top', [0, 145], { y: 787, height: 5 }],
      [{ x: 0 }, 'right', [-195, 0], { x: 0, width: 5 }],
      [{ x: 412, flipHorizontal: true }, 'left', [195, 0], { x: 607, width: 5 }],
    ] as const) {
      const lesson = openWith(with_(fields));
      const before = lesson.text();
      crop(lesson, handle, by);
      expect(lesson.now()).toMatchObject(left);
      // So cropped back to the whole it is where it was.
      crop(lesson, handle, [-by[0], -by[1]]);
      expect(lesson.text()).toBe(before);
    }
    // Turned a quarter, its box runs to the left of its corner and down, and its top side is at the page's right edge.
    const turned = openWith(with_({ x: 612, rotation: 90 }));
    crop(turned, 'bottom', [0, -145]);
    expect(turned.now()).toMatchObject({ x: 612, y: 260, height: 5 });
    // At an angle the corner is rounded, which can put a part that was on the page a hair over its edge.
    for (let angle = 1; angle < 90; angle += 1.37) {
      const reach = boundsOf(with_({ x: 0, rotation: angle }), openWith().page(), measureText)!;
      const start = with_({ x: Math.floor((612 - reach.left - reach.width) * 100) / 100, rotation: angle });
      const lesson = openWith(start);
      crop(lesson, 'left', [196, 0]);
      crop(lesson, 'bottom', [0, -146]);
      expect(apart(start, lesson.now()), `${angle} degrees`).toBeLessThan(0.0051);
    }
  });

  it('brings a picture back by the least that leaves it a page clear of the page, however thin what is left', () => {
    const thin = openWith(with_({ x: 1200 }));
    // Six points of it are left, from 1230 across, and come back to 1224.
    run(thin.doc, edit.cropPicture(thin.page(), thin.now(), { left: 30, top: 0, right: 36, bottom: 150 }, measureText));
    expect(thin.now()).toMatchObject({ x: 1224, width: 6 });
    // Above the page, where it is the bottom of what shows that is a page's height clear: 792.
    const tall = openWith(with_({ y: -935 }));
    crop(tall, 'bottom', [0, -10]);
    expect(tall.now()).toMatchObject({ y: -932, height: 140 });
  });

  it('leaves where it is across one that is cropped up or down, however little of it is on the page', () => {
    const lesson = openWith(with_({ x: 608 }));
    crop(lesson, 'bottom', [0, -50]);
    expect(lesson.now()).toMatchObject({ x: 608, height: 100 });
  });
});

describe('a crop handle', () => {
  const whole = wholePictureOf(picture)!;

  it('is on each corner and side of the part that shows', () => {
    const shows = { left: 20, top: 30, right: 120, bottom: 90 };
    expect(CROP_HANDLES.map((handle) => [handle, ...cropHandleAt(shows, handle)])).toEqual([
      ['top-left', 20, 30], ['top', 70, 30], ['top-right', 120, 30], ['right', 120, 60],
      ['bottom-right', 120, 90], ['bottom', 70, 90], ['bottom-left', 20, 90], ['left', 20, 60],
    ]);
  });

  it('stops at the picture\'s edge, and a point short of the side opposite', () => {
    const shows = { left: 20, top: 30, right: 120, bottom: 90 };
    expect(cropDragged(whole, shows, 'top-left', [-500, -500])).toEqual({ left: 0, top: 0, right: 120, bottom: 90 });
    expect(cropDragged(whole, shows, 'bottom-right', [500, 500])).toEqual({ left: 20, top: 30, right: 200, bottom: 150 });
    expect(cropDragged(whole, shows, 'top-left', [500, 500])).toEqual({ left: 119, top: 89, right: 120, bottom: 90 });
    expect(cropDragged(whole, shows, 'bottom-right', [-500, -500])).toEqual({ left: 20, top: 30, right: 21, bottom: 31 });
  });

  it('of a picture already less than a point across cannot make it anything', () => {
    const sliver = with_({ width: 0.4 });
    const all = wholePictureOf(sliver)!;
    for (const handle of CROP_HANDLES) for (const x of [-9, 0, 0.2, 9]) expect(cropDragged(all, all.shows, handle, [x, 75])).toMatchObject({ left: 0, right: 0.4 });
  });

  it('is in the picture\'s own frame, where the whole of a cropped one is round the part that shows', () => {
    const cropped = with_({ crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 } });
    expect(wholePictureOf(cropped)).toEqual({ corner: [140, 110], width: 400, height: 300, rotation: 0, shows: { left: 100, top: 150, right: 300, bottom: 300 } });
    // Mirrored, the part missing on the left of the file is missing on the right as it is seen.
    const mirrored = { ...cropped, flipVertical: true, crop: { x: 0.1, y: 0.5, width: 0.5, height: 0.5 }, flipHorizontal: true };
    expect(wholePictureOf(mirrored)).toMatchObject({ corner: [80, 260], shows: { left: 160, top: 0, right: 360, bottom: 150 } });
  });
});

describe('a crop that is changed again', () => {
  it('and back to the whole leaves the lesson saved as the same text, however the picture lies', () => {
    for (const [sort, fields] of SORTS.filter(([, each]) => !each.crop)) {
      for (const handle of CROP_HANDLES) {
        const lesson = openWith(with_({ ...fields, group: 'g1', hidden: true }));
        const before = lesson.text();
        const by = [handle.includes('left') ? 33.333 : -33.333, handle.includes('top') ? 17.77 : -17.77] as const;
        crop(lesson, handle, by);
        expect(lesson.text()).not.toBe(before);
        crop(lesson, handle, [-9 * by[0], -9 * by[1]]);
        expect('crop' in lesson.now()).toBe(false);
        expect(lesson.text(), `${sort}, ${handle}`).toBe(before);
      }
    }
  });

  it('after it was resized moves what shows by no more than the rounding can, however many crops follow', () => {
    let seed = 11;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const hundredths = (value: number): number => Math.round(value * 100) / 100;
    for (let turn = 0; turn < 4000; turn++) {
      const rotation = turn % 2 === 0 ? undefined : hundredths(random() * 359);
      // Any box on the hundredths round any part of the file, which is what a resize leaves.
      const start = with_({
        x: 50000, y: 50000, width: hundredths(1 + random() * 500), height: hundredths(1 + random() * 500),
        crop: { x: random() * 0.5, y: random() * 0.5, width: 0.02 + random() * 0.45, height: 0.02 + random() * 0.45 },
        ...(rotation !== undefined && { rotation }), ...(random() < 0.5 && { flipHorizontal: true }), ...(random() < 0.5 && { flipVertical: true }),
      });
      // The whole of one can be very big. On a page this size none of it is ever brought back onto it.
      const lesson = openWith(start, [100000, 100000]);
      for (let each = 0; each < 4; each++) {
        const whole = wholePictureOf(lesson.now())!;
        const handle = CROP_HANDLES[Math.floor(random() * CROP_HANDLES.length)]!;
        const command = edit.cropPicture(lesson.page(), lesson.now(), cropDragged(whole, whole.shows, handle, [random() * whole.width, random() * whole.height]), measureText);
        if (command) lesson.doc.execute(command);
        // A hundredth each way, and turned, as the head of model/crop.ts works out, less than two and a half.
        expect(apart(start, lesson.now()), JSON.stringify(start)).toBeLessThan(rotation === undefined ? 0.01 + 1e-9 : 0.0242);
      }
    }
  });

  it('does not drift: after hundreds of crops of pictures at all angles, each is back where it began', () => {
    // The same numbers every time, so that a failure can be looked at.
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const rotation of [0, 30, 45, 90, 150, 187.53, 210, 300, 330, 359.99]) {
      for (const [width, height] of [[200, 150], [199.99, 33.33], [540, 360.01]] as const) {
        const start = with_({ x: 1500, y: 1500, width, height, rotation: rotation || undefined, ...(random() < 0.5 && { flipHorizontal: true }) });
        if (!rotation) delete start.rotation;
        // On a page with room all round, so that no part that is left showing is off it and brought back.
        const lesson = openWith(start, [3000, 3000]);
        for (let turn = 0; turn < 60; turn++) {
          const whole = wholePictureOf(lesson.now())!;
          const handle = CROP_HANDLES[Math.floor(random() * CROP_HANDLES.length)]!;
          const command = edit.cropPicture(lesson.page(), lesson.now(), cropDragged(whole, whole.shows, handle, [random() * width, random() * height]), measureText);
          if (command) lesson.doc.execute(command);
          // Never out by more than the one rounding of a turned picture's corner, however many went before.
          expect(apart(start, lesson.now()), `${rotation} degrees, crop ${turn}`).toBeLessThan(0.0051);
        }
        const whole = wholePictureOf(lesson.now())!;
        const command = edit.cropPicture(lesson.page(), lesson.now(), { left: 0, top: 0, right: whole.width, bottom: whole.height }, measureText);
        if (command) lesson.doc.execute(command);
        expect(lesson.now(), `${rotation} degrees`).toEqual(start);
      }
    }
  });
});

describe('a cropped picture', () => {
  const shown: Crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
  const cropped = with_({ crop: shown });

  it('is moved, sized, turned, flipped and locked as the box that shows, and its crop is left alone', () => {
    const { doc, page, now } = openWith(cropped);
    expect(boundsOf(now(), page(), measureText)).toEqual({ left: 240, top: 260, width: 200, height: 150 });
    run(doc, edit.moveObjects(page(), ['o1'], 10, 5, measureText));
    run(doc, edit.setFrameField(page(), now(), 'width', 100, measureText));
    expect(now()).toMatchObject({ x: 250, y: 265, width: 100, height: 75 });
    run(doc, edit.turnObject(page(), now(), 40, measureText));
    run(doc, edit.flipObject(page(), now(), 'horizontal', measureText));
    run(doc, edit.flipObject(page(), now(), 'vertical', measureText));
    run(doc, edit.setLocked(page(), ['o1'], true));
    expect(now().crop).toEqual(shown);
    expect(resizePatch(cropped, 'bottom-right', [340, 335], true, page(), measureText)).toEqual({ width: 100, height: 75 });
  });

  it('is copied, pasted, duplicated and dragged as a copy with its crop, and so is its page', () => {
    const { doc, page } = openWith(cropped);
    const newId = (kind: 'o' | 'g'): string => doc.newId(kind);
    const read = parseClip(serializeClip(edit.copyObjects(page(), ['o1'], new Map())!));
    if (!read.ok) throw new Error('The clip was not read.');
    run(doc, edit.pasteObjects(page(), read.clip, newId, measureText));
    run(doc, edit.duplicateObjects(page(), ['o1'], newId, measureText));
    run(doc, edit.dragCopies(page(), ['o1'], 30, 0, newId, measureText));
    run(doc, edit.duplicatePage(doc.lesson, page(), (kind) => doc.newId(kind)));
    const pictures = doc.lesson.pages.flatMap((each) => each.objects as ImageObject[]);
    expect(pictures).toHaveLength(8);
    for (const each of pictures) expect(each.crop).toEqual(shown);
  });

  it('carries its crop after the ways it is mirrored and before its group, wherever it was when it was put on', () => {
    const { doc, page, now } = openWith(with_({ rotation: 30, flipVertical: true, group: 'g1', locked: true }));
    run(doc, edit.cropPicture(page(), now(), pulled(now(), 'top', [0, 20]), measureText, 'ignored'));
    expect(Object.keys(now()).slice(-5)).toEqual(['rotation', 'flipVertical', 'crop', 'group', 'locked']);
  });

  it('whose file says the whole of it shows is taken as not cropped', () => {
    expect(cropOf(with_({ crop: { x: 0, y: 0, width: 1, height: 1 } }))).toBeNull();
    expect(cropOf(cropped)).toEqual(shown);
  });

  it('refuses a crop that is no part of it', () => {
    const { doc, page } = openWith();
    expect(() => doc.execute(updateObject(page().id, 'o1', { crop: { x: 0.5, y: 0, width: 0.6, height: 1 } }))).toThrow('crop must lie within the picture');
  });
});
