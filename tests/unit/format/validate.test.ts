import { describe, expect, it } from 'vitest';
import { describeIssue, validateLesson, validateObject, validatePage } from '../../../src/format';
import { sampleLesson } from '../../helpers/sample';

// Tests break the lesson on purpose, so they reach into it untyped.
type Loose = any;

function issuePaths(value: unknown): string[] {
  const result = validateLesson(value);
  return result.ok ? [] : result.issues.map((issue) => issue.path);
}

describe('validateLesson', () => {
  it("accepts the brief's sample lesson", () => {
    expect(validateLesson(sampleLesson())).toMatchObject({ ok: true });
  });

  it('returns the same object, not a copy', () => {
    const lesson = sampleLesson();
    const result = validateLesson(lesson);
    expect(result.ok && result.value).toBe(lesson);
  });

  it('accepts a blank page, a missing hidden, and shapes with no fill or outline', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].background = null;
    delete lesson.pages[0].objects[0].hidden;
    lesson.pages[0].objects[1].fill = null;
    lesson.pages[0].objects[1].stroke = null;
    delete lesson.pages[0].objects[1].label;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts a line that runs up and to the left', () => {
    const lesson: Loose = sampleLesson();
    Object.assign(lesson.pages[0].objects[1], { shape: 'line', width: -40, height: -10 });
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts a text box that hugs its text', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[0].autoWidth = true;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
    lesson.pages[0].objects[0].autoWidth = false;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts an object that is locked, or says it is not', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[0].locked = true;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
    lesson.pages[0].objects[0].locked = false;
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts objects that share a group, on any layers, and one that is the only one with its group', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[0].group = 'g1';
    lesson.pages[0].objects[2].group = 'g1';
    lesson.pages[0].objects[1].group = 'left-over';
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('refuses a group on class ink, which is never picked up to be grouped', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[3].group = 'g1';
    const result = validateLesson(lesson);
    expect(!result.ok && result.issues.map(describeIssue)).toEqual([
      'pages[0].objects[3].group must not be given for ink on the class layer, which is never grouped',
    ]);
  });

  it('accepts an object moved in class, by any amount either way, in points', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[0].movedInClass = [120.5, -40];
    lesson.pages[0].objects[2].movedInClass = [-3, 0];
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts objects of every kind on the class layer, above Upper', () => {
    const lesson: Loose = sampleLesson();
    expect(lesson.pages[0].objects[3]).toMatchObject({ type: 'ink', layer: 'class' });
    lesson.pages[0].objects[0].layer = 'class';
    lesson.pages[0].objects[1].layer = 'class';
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('does not ask a page for class ink of its own: that is on the class layer', () => {
    const lesson: Loose = sampleLesson();
    expect(lesson.pages[0]).not.toHaveProperty('classInk');
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('accepts colours with an alpha channel', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[2].color = '#ffe60080';
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('keeps fields it does not know', () => {
    const lesson: Loose = sampleLesson();
    lesson.author = 'B';
    lesson.pages[0].notes = 'ask about friction';
    lesson.pages[0].objects[0].rotation = 15;
    const result = validateLesson(lesson);
    expect(result).toMatchObject({ ok: true });
    expect(lesson.pages[0].objects[0].rotation).toBe(15);
  });

  it('accepts an object type from a newer build', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects.push({ id: 'o9', type: 'video', layer: 'base', z: 0, src: 'assets/a.webm' });
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it('still checks the common fields of an object type it does not know', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects.push({ id: 'o9', type: 'video', layer: 'sky', z: 0 });
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[4].layer']);
  });

  const broken: Array<[name: string, breakIt: (lesson: Loose) => void, path: string]> = [
    ['another format', (l) => (l.format = 'flipchart'), 'format'],
    ['a fractional version', (l) => (l.formatVersion = 1.5), 'formatVersion'],
    ['no title', (l) => delete l.title, 'title'],
    ['no pages', (l) => (l.pages = []), 'pages'],
    ['a page that is not an object', (l) => (l.pages[0] = 'p1'), 'pages[0]'],
    ['an empty page id', (l) => (l.pages[0].id = ''), 'pages[0].id'],
    ['a zero page height', (l) => (l.pages[0].size = [612, 0]), 'pages[0].size'],
    ['a page size with three numbers', (l) => (l.pages[0].size = [612, 792, 1]), 'pages[0].size'],
    ['a missing background', (l) => delete l.pages[0].background, 'pages[0].background'],
    [
      'a background outside assets/',
      (l) => (l.pages[0].background.asset = '../secrets.pdf'),
      'pages[0].background.asset',
    ],
    ['pdfPage 0', (l) => (l.pages[0].background.pdfPage = 0), 'pages[0].background.pdfPage'],
    ['objects that are not a list', (l) => (l.pages[0].objects = {}), 'pages[0].objects'],
    ['a layer that does not exist', (l) => (l.pages[0].objects[0].layer = 'top'), 'pages[0].objects[0].layer'],
    ['z as text', (l) => (l.pages[0].objects[0].z = '0'), 'pages[0].objects[0].z'],
    ['hidden as text', (l) => (l.pages[0].objects[0].hidden = 'yes'), 'pages[0].objects[0].hidden'],
    ['locked as text', (l) => (l.pages[0].objects[0].locked = 'yes'), 'pages[0].objects[0].locked'],
    ['group as a number', (l) => (l.pages[0].objects[0].group = 1), 'pages[0].objects[0].group'],
    ['group as nothing', (l) => (l.pages[0].objects[0].group = null), 'pages[0].objects[0].group'],
    ['group with no id in it', (l) => (l.pages[0].objects[0].group = ''), 'pages[0].objects[0].group'],
    ['movedInClass as one number', (l) => (l.pages[0].objects[0].movedInClass = 12), 'pages[0].objects[0].movedInClass'],
    ['movedInClass with three numbers', (l) => (l.pages[0].objects[0].movedInClass = [1, 2, 3]), 'pages[0].objects[0].movedInClass'],
    ['movedInClass with text in it', (l) => (l.pages[0].objects[0].movedInClass = [1, '2']), 'pages[0].objects[0].movedInClass'],
    ['movedInClass that is not finite', (l) => (l.pages[0].objects[0].movedInClass = [NaN, 0]), 'pages[0].objects[0].movedInClass'],
    ['text with no font size', (l) => delete l.pages[0].objects[0].fontSize, 'pages[0].objects[0].fontSize'],
    ['text with zero width', (l) => (l.pages[0].objects[0].width = 0), 'pages[0].objects[0].width'],
    ['autoWidth as text', (l) => (l.pages[0].objects[0].autoWidth = 'yes'), 'pages[0].objects[0].autoWidth'],
    ['a named colour', (l) => (l.pages[0].objects[0].color = 'red'), 'pages[0].objects[0].color'],
    ['an alignment that does not exist', (l) => (l.pages[0].objects[0].align = 'justify'), 'pages[0].objects[0].align'],
    ['x that is not finite', (l) => (l.pages[0].objects[0].x = Infinity), 'pages[0].objects[0].x'],
    ['a shape kind that does not exist', (l) => (l.pages[0].objects[1].shape = 'star'), 'pages[0].objects[1].shape'],
    ['a rectangle with negative width', (l) => (l.pages[0].objects[1].width = -1), 'pages[0].objects[1].width'],
    ['a negative stroke width', (l) => (l.pages[0].objects[1].strokeWidth = -1), 'pages[0].objects[1].strokeWidth'],
    ['a fill left out', (l) => delete l.pages[0].objects[1].fill, 'pages[0].objects[1].fill'],
    ['toggle that is not a list', (l) => (l.pages[0].objects[1].onTap = { toggle: 'o1' }), 'pages[0].objects[1].onTap.toggle'],
    ['onTap that is not an object', (l) => (l.pages[0].objects[1].onTap = 'o1'), 'pages[0].objects[1].onTap'],
    ['ink with no points', (l) => (l.pages[0].objects[2].points = []), 'pages[0].objects[2].points'],
    ['a point with no pressure', (l) => (l.pages[0].objects[2].points[1] = [104, 203]), 'pages[0].objects[2].points[1]'],
    ['pressure above 1', (l) => (l.pages[0].objects[2].points[1] = [104, 203, 1.5]), 'pages[0].objects[2].points[1]'],
    ['class ink with zero width', (l) => (l.pages[0].objects[3].width = 0), 'pages[0].objects[3].width'],
    ['class ink with no id', (l) => delete l.pages[0].objects[3].id, 'pages[0].objects[3].id'],
  ];

  it.each(broken)('rejects %s', (_name, breakIt, path) => {
    const lesson = sampleLesson();
    breakIt(lesson);
    expect(issuePaths(lesson)).toEqual([path]);
  });

  it('rejects things that are not lessons at all', () => {
    expect(issuePaths(null)).toEqual(['']);
    expect(issuePaths([])).toEqual(['']);
    expect(issuePaths('lesson')).toEqual(['']);
  });

  it('rejects an id used twice on a page', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[2].id = 'o1';
    const result = validateLesson(lesson);
    expect(result).toMatchObject({
      ok: false,
      issues: [{ path: 'pages[0].objects[2].id', message: '"o1" is already used by pages[0].objects[0]' }],
    });
  });

  it('rejects an id shared between class ink and another object', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[3].id = 'o2';
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[3].id']);
  });

  it('rejects an id used on two different pages', () => {
    const lesson: Loose = sampleLesson();
    const second = structuredClone(lesson.pages[0]);
    second.id = 'p2';
    second.objects = [{ ...second.objects[0] }];
    lesson.pages.push(second);
    expect(issuePaths(lesson)).toEqual(['pages[1].objects[0].id']);
  });

  it('reports every problem, not just the first', () => {
    const lesson: Loose = sampleLesson();
    lesson.title = 7;
    lesson.pages[0].objects[0].bold = 'yes';
    lesson.pages[0].objects[1].height = -5;
    expect(issuePaths(lesson)).toEqual(['title', 'pages[0].objects[0].bold', 'pages[0].objects[1].height']);
  });

  it('reports one issue for a stroke with many bad points', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[2].points = Array.from({ length: 500 }, () => [0, 0]);
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[2].points[0]']);
  });
});

describe('validating one piece', () => {
  it('accepts each piece of the sample on its own', () => {
    const page = sampleLesson().pages[0]!;
    expect(validatePage(page)).toMatchObject({ ok: true });
    for (const object of page.objects) expect(validateObject(object)).toMatchObject({ ok: true });
  });

  it('names the field without a page prefix', () => {
    const object: Loose = sampleLesson().pages[0]!.objects[0];
    object.fontSize = -2;
    const result = validateObject(object);
    expect(result).toMatchObject({ ok: false, issues: [{ path: 'fontSize' }] });
  });

  it('rejects a page whose own ids repeat', () => {
    const page: Loose = sampleLesson().pages[0];
    page.objects[3].id = 'p1';
    const result = validatePage(page);
    expect(result).toMatchObject({
      ok: false,
      issues: [{ path: 'objects[3].id', message: '"p1" is already used by the page' }],
    });
  });
});

describe('describeIssue', () => {
  it('reads as a sentence fragment', () => {
    expect(describeIssue({ path: 'pages[0].size', message: 'must be [width, height]' })).toBe(
      'pages[0].size must be [width, height]',
    );
    expect(describeIssue({ path: '', message: 'must be an object' })).toBe('lesson must be an object');
  });
});

describe('a turned object', () => {
  const turned = (fields: Record<string, unknown>): unknown => ({
    id: 'o1', type: 'shape', shape: 'rect', layer: 'middle', z: 0, x: 10, y: 10, width: 40, height: 20, fill: null, stroke: '#1c2530', strokeWidth: 1, ...fields,
  });
  const words = (fields: Record<string, unknown>): unknown => ({
    id: 'o2', type: 'text', layer: 'middle', z: 1, x: 10, y: 10, width: 40, text: 'Hi', fontSize: 12, bold: false, italic: false, align: 'left', color: '#1c2530', ...fields,
  });

  it('may carry an angle from 0 up to but not including 360, on a text box, a rectangle or an ellipse', () => {
    for (const rotation of [0, 0.01, 90, 359.99]) {
      expect(validateObject(turned({ rotation })), String(rotation)).toMatchObject({ ok: true });
      expect(validateObject(turned({ shape: 'ellipse', rotation })), String(rotation)).toMatchObject({ ok: true });
      expect(validateObject(words({ rotation })), String(rotation)).toMatchObject({ ok: true });
    }
  });

  it('is refused with an angle that is not such a number', () => {
    for (const rotation of [-1, 360, 720, '30', null, Number.NaN]) {
      for (const object of [turned({ rotation }), words({ rotation })]) {
        const result = validateObject(object);
        expect(!result.ok && result.issues.map((issue) => issue.path), String(rotation)).toEqual(['rotation']);
      }
    }
  });

  const stroke = (fields: Record<string, unknown>): unknown => ({
    id: 'o3', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 3, points: [[10, 10, 0.5], [40, 20, 0.5]], ...fields,
  });

  it('may be a stroke of ink, with the same angles', () => {
    for (const rotation of [0, 0.01, 90, 359.99]) expect(validateObject(stroke({ rotation })), String(rotation)).toMatchObject({ ok: true });
    for (const rotation of [-1, 360, '30', null]) {
      const result = validateObject(stroke({ rotation }));
      expect(!result.ok && result.issues.map((issue) => issue.path), String(rotation)).toEqual(['rotation']);
    }
  });

  it('is refused if it is class ink, which is never turned', () => {
    const result = validateObject(stroke({ layer: 'class', rotation: 30 }));
    expect(!result.ok && result.issues.map(describeIssue)).toEqual(['rotation must not be given for ink on the class layer, which is never turned']);
    expect(validateObject(stroke({ layer: 'class' }))).toMatchObject({ ok: true });
  });

  it('is refused if it is a line, which is turned by its ends', () => {
    const result = validateObject(turned({ shape: 'line', rotation: 30 }));
    expect(!result.ok && result.issues.map(describeIssue)).toEqual(['rotation must not be given for a line, which is turned by moving its ends']);
  });
});

describe('a picture', () => {
  const picture = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'o1', type: 'image', layer: 'middle', z: 0, x: 40, y: 60, width: 200, height: 150, asset: 'assets/0a1b2c.png', ...fields,
  });
  const whatIsWrong = (object: unknown): string[] => {
    const result = validateObject(object);
    return result.ok ? [] : result.issues.map(describeIssue);
  };

  it('is its place, its width and height, and the path of its file inside the lesson', () => {
    expect(validateObject(picture())).toMatchObject({ ok: true });
    for (const asset of ['assets/0a1b2c.jpg', 'assets/0a1b2c.webp', 'assets/0a1b2c.gif', 'assets/0a1b2c.svg']) {
      expect(validateObject(picture({ asset })), asset).toMatchObject({ ok: true });
    }
  });

  it('may be anywhere, on any layer, hidden, locked, moved in class and a button, as a rectangle may', () => {
    const anywhere = picture({ x: -30.5, y: 900, layer: 'class', hidden: true, locked: true, movedInClass: [4, -2], onTap: { toggle: ['o2'] } });
    expect(validateObject(anywhere)).toMatchObject({ ok: true });
  });

  it('may be turned, by an angle from 0 up to but not including 360, as a rectangle is', () => {
    for (const rotation of [0, 0.01, 90, 359.99]) expect(validateObject(picture({ rotation })), String(rotation)).toMatchObject({ ok: true });
    for (const rotation of [-1, 360, '30', null, Number.NaN]) {
      expect(whatIsWrong(picture({ rotation })), String(rotation)).toEqual(['rotation must be a number of degrees from 0 up to but not including 360']);
    }
  });

  it('may be mirrored left to right, top to bottom or both, each said by a field that is true or false', () => {
    for (const fields of [{ flipHorizontal: true }, { flipVertical: true }, { flipHorizontal: true, flipVertical: true, rotation: 30 }, { flipHorizontal: false, flipVertical: false }]) {
      expect(validateObject(picture(fields)), JSON.stringify(fields)).toMatchObject({ ok: true });
    }
    for (const value of ['horizontal', 1, null]) {
      expect(whatIsWrong(picture({ flipHorizontal: value })), String(value)).toEqual(['flipHorizontal must be true or false']);
      expect(whatIsWrong(picture({ flipVertical: value })), String(value)).toEqual(['flipVertical must be true or false']);
    }
  });

  it('may be cropped, to a part of itself given as fractions of the whole', () => {
    const third = 1 / 3;
    for (const crop of [{ x: 0.25, y: 0, width: 0.5, height: 1 }, { x: 0, y: 0, width: 1, height: 1 }, { x: 0.7, y: third, width: 0.3, height: 2 * third }]) {
      expect(validateObject(picture({ crop })), JSON.stringify(crop)).toMatchObject({ ok: true });
    }
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    const within = 'crop must lie within the picture, which is 1 across and 1 down';
    const wrong: Array<[unknown, string[]]> = [
      [null, ['crop must be an object']],
      [[0, 0, 1, 1], ['crop must be an object']],
      [{ ...whole, x: '0' }, ['crop.x must be a number']],
      [{ ...whole, y: NaN }, ['crop.y must be a number']],
      [{ x: 0, y: 0, width: 1 }, ['crop.height must be a number']],
      [{ ...whole, x: -0.1 }, ['crop.x must be 0 or more']],
      [{ ...whole, width: 0 }, ['crop.width must be more than 0']],
      [{ ...whole, height: -1 }, ['crop.height must be more than 0']],
      [{ ...whole, width: 1.5 }, [within]],
      [{ ...whole, y: 0.2 }, [within]],
      [{ x: 0.5, y: 0, width: 0.500001, height: 1 }, [within]],
    ];
    for (const [crop, issues] of wrong) expect(whatIsWrong(picture({ crop })), JSON.stringify(crop)).toEqual(issues);
  });

  const damaged: Array<[name: string, fields: Record<string, unknown>, wrong: string]> = [
    ['no place across', { x: undefined }, 'x must be a number'],
    ['a place that is not finite', { y: Infinity }, 'y must be a number'],
    ['no width', { width: undefined }, 'width must be a number'],
    ['no width to speak of', { width: 0 }, 'width must be more than 0'],
    ['a height less than nothing', { height: -5 }, 'height must be more than 0'],
    ['a height as text', { height: '150' }, 'height must be a number'],
    ['no file', { asset: undefined }, 'asset must be a file inside assets/'],
    ['a file that is not text', { asset: 7 }, 'asset must be a file inside assets/'],
    ['a file outside assets/', { asset: '../secrets.png' }, 'asset must be a file inside assets/'],
    ['a file in a folder inside assets/', { asset: 'assets/more/0a1b2c.png' }, 'asset must be a file inside assets/'],
    ['a file on the web', { asset: 'https://example.com/cat.png' }, 'asset must be a file inside assets/'],
  ];

  it.each(damaged)('is refused with %s', (_name, fields, wrong) => {
    expect(whatIsWrong(picture(fields))).toEqual([wrong]);
  });

  it('is refused in a lesson, with where it is', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects.push(picture({ id: 'o9', width: 0, asset: 'cat.png' }));
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[4].width', 'pages[0].objects[4].asset']);
  });

  it('keeps a field it does not know, as every object does', () => {
    const newer = picture({ flipped: 'horizontal' });
    expect(validateObject(newer)).toMatchObject({ ok: true });
    expect(newer.flipped).toBe('horizontal');
  });
});

describe('a polygon', () => {
  const polygon = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'o1', type: 'polygon', layer: 'middle', z: 0, points: [[100, 60], [160, 180.25], [40, 180.25]], fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, ...fields,
  });
  const whatIsWrong = (object: unknown): string[] => {
    const result = validateObject(object);
    return result.ok ? [] : result.issues.map(describeIssue);
  };

  it('is its corners, three or more, a fill, an outline and how wide the outline is', () => {
    expect(validateObject(polygon())).toMatchObject({ ok: true });
    const twelve = Array.from({ length: 12 }, (_, index) => [index * 10, index % 2 === 0 ? 0 : 50]);
    expect(validateObject(polygon({ points: twelve }))).toMatchObject({ ok: true });
  });

  it('may have no fill, no outline, or neither, as a rectangle may', () => {
    expect(validateObject(polygon({ fill: null }))).toMatchObject({ ok: true });
    expect(validateObject(polygon({ stroke: null, strokeWidth: 0 }))).toMatchObject({ ok: true });
    expect(validateObject(polygon({ fill: null, stroke: null }))).toMatchObject({ ok: true });
  });

  it('may be anywhere, on any layer, hidden, locked, grouped, moved in class and a button, as a rectangle may', () => {
    const anywhere = polygon({ points: [[-30.5, 900], [20, 950], [-40, 990]], layer: 'class', hidden: true, locked: true, group: 'g1', movedInClass: [4, -2], onTap: { toggle: ['o2'] } });
    expect(validateObject(anywhere)).toMatchObject({ ok: true });
  });

  it('may be turned, by an angle from 0 up to but not including 360', () => {
    for (const rotation of [0, 0.01, 90, 359.99]) expect(validateObject(polygon({ rotation })), String(rotation)).toMatchObject({ ok: true });
    for (const rotation of [-1, 360, '30', null, Number.NaN]) {
      expect(whatIsWrong(polygon({ rotation })), String(rotation)).toEqual(['rotation must be a number of degrees from 0 up to but not including 360']);
    }
  });

  const damaged: Array<[name: string, fields: Record<string, unknown>, wrong: string]> = [
    ['no corners', { points: undefined }, 'points must be a list with at least three corners'],
    ['corners that are not a list', { points: '100,60 160,180 40,180' }, 'points must be a list with at least three corners'],
    ['an empty list of corners', { points: [] }, 'points must be a list with at least three corners'],
    ['two corners', { points: [[100, 60], [160, 180]] }, 'points must be a list with at least three corners'],
    ['a corner with one number', { points: [[100, 60], [160], [40, 180]] }, 'points[1] must be [x, y]'],
    ['a corner with a pressure, as ink has', { points: [[100, 60, 0.5], [160, 180], [40, 180]] }, 'points[0] must be [x, y]'],
    ['a corner that is not finite', { points: [[100, 60], [160, 180], [40, Infinity]] }, 'points[2] must be [x, y]'],
    ['a corner as text', { points: [[100, 60], ['160', 180], [40, 180]] }, 'points[1] must be [x, y]'],
    ['a corner that is no list', { points: [[100, 60], [160, 180], { x: 40, y: 180 }] }, 'points[2] must be [x, y]'],
    ['no fill said', { fill: undefined }, 'fill must be a hex color such as #1c2530, or null'],
    ['a fill that is no colour', { fill: 'blue' }, 'fill must be a hex color such as #1c2530, or null'],
    ['no outline said', { stroke: undefined }, 'stroke must be a hex color such as #1c2530, or null'],
    ['no width of outline', { strokeWidth: undefined }, 'strokeWidth must be a number'],
    ['an outline less than nothing wide', { strokeWidth: -1 }, 'strokeWidth must be 0 or more'],
  ];

  it.each(damaged)('is refused with %s', (_name, fields, wrong) => {
    expect(whatIsWrong(polygon(fields))).toEqual([wrong]);
  });

  it('is told of one bad corner only, the first, however many there are', () => {
    expect(whatIsWrong(polygon({ points: [[1], [2], [3], [4]] }))).toEqual(['points[0] must be [x, y]']);
  });

  it('is refused in a lesson, with where it is', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects.push(polygon({ id: 'o9', points: [[1, 2]], fill: 7 }));
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[4].points', 'pages[0].objects[4].fill']);
  });

  it('keeps a field it does not know, as every object does', () => {
    const newer = polygon({ corners: 'rounded' });
    expect(validateObject(newer)).toMatchObject({ ok: true });
    expect(newer.corners).toBe('rounded');
  });
});

describe('what an object does when it is tapped', () => {
  /** The sample's button with its fields changed, on its page: `o2`, which shows and hides `o1`. */
  const button = (change: Loose): Loose => {
    const lesson: Loose = sampleLesson();
    const { onTap: _onTap, ...plain } = lesson.pages[0].objects[1];
    return { ...plain, ...change };
  };
  const issues = (object: Loose): string[] => {
    const result = validateObject(object);
    return result.ok ? [] : result.issues.map(describeIssue);
  };

  it.each([['first'], ['previous'], ['next'], ['last'], ['back']])('may be a jump to the %s page', (to) => {
    expect(issues(button({ jump: { to } }))).toEqual([]);
  });

  it('may be a jump to a chosen page, by the page’s id, whether or not the lesson has that page', () => {
    expect(issues(button({ jump: { to: 'page', page: 'p2' } }))).toEqual([]);
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[1].jump = { to: 'page', page: 'a-page-that-is-gone' };
    expect(validateLesson(lesson)).toMatchObject({ ok: true });
  });

  it.each([
    ['a jump that is not an object', { jump: 'next' }, 'jump must be an object'],
    ['a jump to nowhere named', { jump: {} }, 'jump.to must be one of: page, first, previous, next, last, back'],
    ['a jump to a place this version does not know', { jump: { to: 'random' } }, 'jump.to must be one of: page, first, previous, next, last, back'],
    ['a jump to a chosen page that names none', { jump: { to: 'page' } }, 'jump.page must be the id of a page'],
    ['a jump to a chosen page with no id', { jump: { to: 'page', page: '' } }, 'jump.page must be the id of a page'],
    ['a jump to a chosen page by its number', { jump: { to: 'page', page: 2 } }, 'jump.page must be the id of a page'],
    ['a jump that names a page and is not to a chosen page', { jump: { to: 'next', page: 'p2' } }, 'jump.page must not be given unless the jump is to a chosen page'],
  ])('refuses %s', (_what, change, said) => {
    expect(issues(button(change))).toEqual([said]);
  });

  it('may be a web link, over https or http', () => {
    expect(issues(button({ link: 'https://example.com/' }))).toEqual([]);
    expect(issues(button({ link: 'http://example.org/a/page?of=it#here' }))).toEqual([]);
  });

  it.each([
    ['a script', 'javascript:alert(1)'],
    ['data', 'data:text/html,hello'],
    ['a file on this Mac', 'file:///Users/someone/secret.txt'],
    ['an address with no scheme', 'example.com'],
    ['what is no address at all', 'http://'],
    ['nothing', ''],
    ['a number', 7],
    ['a list', ['https://example.com/']],
  ])('refuses a link that is %s', (_what, link) => {
    expect(issues(button({ link }))).toEqual(['link must be a web address that starts with https:// or http://']);
  });

  it('refuses a whole lesson that holds a link that is not a web address, and says where', () => {
    const lesson: Loose = sampleLesson();
    lesson.pages[0].objects[1].link = 'javascript:alert(document.cookie)';
    expect(issuePaths(lesson)).toEqual(['pages[0].objects[1].link']);
  });

  it('accepts an object that holds more than one of the three, as a copy of the app from before jumps can leave one', () => {
    expect(issues(button({ onTap: { toggle: ['o1'] }, jump: { to: 'next' }, link: 'https://example.com/' }))).toEqual([]);
  });

  it('accepts either on any kind of object, as it accepts a list to show and hide on any', () => {
    const lesson: Loose = sampleLesson();
    for (const object of lesson.pages[0].objects) {
      expect(issues({ ...object, jump: { to: 'next' } }), object.type).toEqual([]);
      expect(issues({ ...object, link: 'https://example.com/' }), object.type).toEqual([]);
    }
  });
});

describe('the marks on the words of a text box', () => {
  const text = (runs: unknown): Loose => ({ id: 'o1', type: 'text', layer: 'middle', z: 0, x: 10, y: 10, width: 200, text: 'Heat rises', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530', runs });
  const paths = (runs: unknown): string[] => {
    const result = validateObject(text(runs));
    return result.ok ? [] : result.issues.map((issue) => issue.path);
  };

  it('are a list of stretches of the words, each with where it starts and ends and what it is marked with', () => {
    expect(paths([{ start: 0, end: 4, bold: true }])).toEqual([]);
    expect(paths([{ start: 0, end: 4, bold: true, italic: true, underline: true, shift: 'sub' }, { start: 5, end: 10, shift: 'super' }])).toEqual([]);
    expect(paths([])).toEqual([]);
  });

  it('are read however the stretches lie: out of order, over one another, empty, past the end of the words, or marked false', () => {
    expect(paths([{ start: 5, end: 10, bold: true }, { start: 0, end: 7, italic: true }, { start: 3, end: 3, bold: true }, { start: 8, end: 400, underline: true }, { start: 0, end: 2, bold: false }])).toEqual([]);
  });

  it('keep a key that is not known, as every object does', () => {
    expect(paths([{ start: 0, end: 4, bold: true, glow: { colour: '#ff0000' } }])).toEqual([]);
  });

  it('are refused when they are not a list of such stretches, with where', () => {
    expect(paths('bold')).toEqual(['runs']);
    expect(paths({ start: 0, end: 4 })).toEqual(['runs']);
    expect(paths([null])).toEqual(['runs[0]']);
    expect(paths([{ end: 4, bold: true }])).toEqual(['runs[0].start']);
    expect(paths([{ start: 0, end: 1.5, bold: true }])).toEqual(['runs[0].end']);
    expect(paths([{ start: -1, end: 4, bold: true }])).toEqual(['runs[0].start']);
    expect(paths([{ start: 0, end: 4, bold: 'yes' }])).toEqual(['runs[0].bold']);
    expect(paths([{ start: 0, end: 4, italic: 1 }])).toEqual(['runs[0].italic']);
    expect(paths([{ start: 0, end: 4, underline: null }])).toEqual(['runs[0].underline']);
    expect(paths([{ start: 0, end: 4, shift: 'up' }])).toEqual(['runs[0].shift']);
  });

  it('may hold a web link on a stretch, over https or http, as an object may', () => {
    expect(paths([{ start: 0, end: 4, link: 'https://example.com/' }])).toEqual([]);
    expect(paths([{ start: 0, end: 4, bold: true, link: 'http://example.org/a/page?of=it#here' }, { start: 4, end: 10, link: 'https://example.com/' }])).toEqual([]);
  });

  it.each([
    ['a script', 'javascript:alert(1)'],
    ['a file on this Mac', 'file:///etc/passwd'],
    ['what it shows itself', 'data:text/html,hello'],
    ['a bare name', 'example.com'],
    ['nothing', ''],
    ['not text', 7],
    ['false', false],
    ['null', null],
  ])('are refused with a link on a stretch that is %s, in the words a link on an object is refused in', (_what, link) => {
    const result = validateObject(text([{ start: 0, end: 4, bold: true }, { start: 5, end: 10, link }]));
    expect(result.ok ? [] : result.issues).toEqual([{ path: 'runs[1].link', message: 'must be a web address that starts with https:// or http://' }]);
    // The very words, and the very rule, that an object's own link is refused by.
    const onObject = validateObject({ ...text(undefined), link });
    expect(onObject.ok ? [] : onObject.issues.map((issue) => issue.message)).toEqual(['must be a web address that starts with https:// or http://']);
  });

  it('may hold a color on a stretch, written as the box writes its own: with capitals or small letters, and see-through or not', () => {
    expect(paths([{ start: 0, end: 4, color: '#c0392b' }])).toEqual([]);
    expect(paths([{ start: 0, end: 4, bold: true, link: 'https://example.com/', color: '#C0392B' }, { start: 4, end: 10, color: '#ffe60080' }])).toEqual([]);
  });

  it.each([
    ['a named color', 'red'],
    ['three digits', '#fff'],
    ['no #', 'c0392b'],
    ['nothing', ''],
    ['not text', 7],
    ['false', false],
    ['null', null],
  ])('are refused with a color on a stretch that is %s, in the words the color of a box is refused in', (_what, color) => {
    const result = validateObject(text([{ start: 0, end: 4, bold: true }, { start: 5, end: 10, color }]));
    expect(result.ok ? [] : result.issues).toEqual([{ path: 'runs[1].color', message: 'must be a hex color such as #1c2530' }]);
    // The very words, and the very rule, that the box's own color is refused by.
    const onBox = validateObject({ ...text(undefined), color });
    expect(onBox.ok ? [] : onBox.issues).toEqual([{ path: 'color', message: 'must be a hex color such as #1c2530' }]);
  });

  it('are not for a shape, whose label is not marked: there the field is one not known, and kept', () => {
    const shape = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 0, y: 0, width: 10, height: 10, fill: null, stroke: '#000000', strokeWidth: 1, label: 'Heat', runs: 'anything' };
    expect(validateObject(shape)).toMatchObject({ ok: true });
  });
});
