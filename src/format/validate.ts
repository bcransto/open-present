import { isHexColor } from './color';
import { isFields } from './fields';
import type { Fields } from './fields';
import { isWebAddress } from './link';
import { JUMP_PLACES, LAYERS, SHAPE_KINDS, TEXT_ALIGNMENTS, TEXT_SHIFTS, isObjectType } from './types';
import type { Lesson, LessonObject, ObjectType, Page } from './types';
import { FORMAT } from './version';

/** One thing wrong with a lesson, and where. `path` is empty for the root. */
export interface Issue {
  path: string;
  message: string;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

type Report = (path: string, message: string) => void;

const ASSET_PATH = /^assets\/[\w.-]+$/;

/** True if the value is the path of a file kept inside a lesson file: straight inside `assets/`, and nowhere else. */
export function isAssetPath(value: unknown): value is string {
  return typeof value === 'string' && ASSET_PATH.test(value);
}

/** `pages[0].objects[2].fontSize must be more than 0` */
export function describeIssue(issue: Issue): string {
  return `${issue.path || 'lesson'} ${issue.message}`;
}

function at(path: string, key: string | number): string {
  if (typeof key === 'number') return `${path}[${key}]`;
  return path ? `${path}.${key}` : key;
}

function wantString(o: Fields, key: string, path: string, report: Report, allowEmpty = true): void {
  const value = o[key];
  if (typeof value !== 'string') report(at(path, key), 'must be a string');
  else if (!allowEmpty && value === '') report(at(path, key), 'must not be empty');
}

interface NumberRule {
  integer?: boolean;
  min?: number;
  above?: number;
}

function wantNumber(o: Fields, key: string, path: string, report: Report, rule: NumberRule = {}): void {
  const value = o[key];
  const where = at(path, key);
  if (typeof value !== 'number' || !Number.isFinite(value)) return report(where, 'must be a number');
  if (rule.integer && !Number.isInteger(value)) report(where, 'must be a whole number');
  if (rule.min !== undefined && value < rule.min) report(where, `must be ${rule.min} or more`);
  if (rule.above !== undefined && value <= rule.above) report(where, `must be more than ${rule.above}`);
}

function wantBoolean(o: Fields, key: string, path: string, report: Report): void {
  if (typeof o[key] !== 'boolean') report(at(path, key), 'must be true or false');
}

function wantOneOf(o: Fields, key: string, path: string, report: Report, allowed: readonly string[]): void {
  const value = o[key];
  if (typeof value !== 'string' || !allowed.includes(value)) {
    report(at(path, key), `must be one of: ${allowed.join(', ')}`);
  }
}

function wantColor(o: Fields, key: string, path: string, report: Report, nullable = false): void {
  const value = o[key];
  if (nullable && value === null) return;
  if (!isHexColor(value)) {
    report(at(path, key), `must be a hex color such as #1c2530${nullable ? ', or null' : ''}`);
  }
}

/** An angle an object is turned to: from 0 up to but not including 360 degrees. */
function checkRotation(value: unknown, path: string, report: Report): void {
  const ok = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 360;
  if (!ok) report(path, 'must be a number of degrees from 0 up to but not including 360');
}

function checkPoints(value: unknown, path: string, report: Report): void {
  if (!Array.isArray(value) || value.length === 0) {
    return report(path, 'must be a list with at least one point');
  }
  for (let i = 0; i < value.length; i++) {
    const point: unknown = value[i];
    const ok =
      Array.isArray(point) &&
      point.length === 3 &&
      point.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
      point[2] >= 0 &&
      point[2] <= 1;
    // A stroke can hold thousands of points, so stop at the first bad one.
    if (!ok) return report(at(path, i), 'must be [x, y, pressure] with pressure from 0 to 1');
  }
}

/** The corners of a polygon: three or more places on the page. */
function checkCorners(value: unknown, path: string, report: Report): void {
  if (!Array.isArray(value) || value.length < 3) {
    return report(path, 'must be a list with at least three corners');
  }
  for (let i = 0; i < value.length; i++) {
    const corner: unknown = value[i];
    const ok = Array.isArray(corner) && corner.length === 2 && corner.every((n) => typeof n === 'number' && Number.isFinite(n));
    // As with a stroke's points: stop at the first bad one.
    if (!ok) return report(at(path, i), 'must be [x, y]');
  }
}

function checkOffset(value: unknown, path: string, report: Report): void {
  const ok = Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!ok) report(path, 'must be [dx, dy] in points');
}

function checkTap(value: unknown, path: string, report: Report): void {
  if (!isFields(value)) return report(path, 'must be an object');
  const toggle = value.toggle;
  if (!Array.isArray(toggle) || !toggle.every((id) => typeof id === 'string' && id !== '')) {
    report(at(path, 'toggle'), 'must be a list of object ids');
  }
}

/** Every word a jump's `to` can be: a chosen page, and the places found from where the teacher is. */
const JUMPS_TO = ['page', ...JUMP_PLACES];

/**
 * Where a tap goes. A chosen page is named by its id, and need not be in the
 * lesson: its page may have been deleted by a build that knows nothing of
 * jumps, and a jump to nowhere does nothing.
 */
function checkJump(value: unknown, path: string, report: Report): void {
  if (!isFields(value)) return report(path, 'must be an object');
  wantOneOf(value, 'to', path, report, JUMPS_TO);
  if (value.to === 'page') {
    if (typeof value.page !== 'string' || value.page === '') report(at(path, 'page'), 'must be the id of a page');
  } else if (value.page !== undefined) {
    report(at(path, 'page'), 'must not be given unless the jump is to a chosen page');
  }
}

/** The web address a tap opens, on an object or on some words of a text box. What may be one is said once, by `isWebAddress`. */
function checkLink(value: unknown, path: string, report: Report): void {
  if (!isWebAddress(value)) report(path, 'must be a web address that starts with https:// or http://');
}

/**
 * The marks on the words of a text box. Each stretch has to be made as one
 * is: a whole number for where it starts and where it ends, and each mark
 * it gives of the sort that mark is, a link and a color among them. How the stretches lie is not looked at
 * here. Out of order, over one another, empty or past the end of the words,
 * they are read by one rule, `runsIn` in `src/model/runs.ts`, and a file
 * that holds them so is still a lesson.
 */
function checkRuns(value: unknown, path: string, report: Report): void {
  if (!Array.isArray(value)) return report(path, 'must be a list of stretches of the words');
  value.forEach((run: unknown, index) => {
    const where = at(path, index);
    if (!isFields(run)) return report(where, 'must be an object');
    wantNumber(run, 'start', where, report, { integer: true, min: 0 });
    wantNumber(run, 'end', where, report, { integer: true, min: 0 });
    for (const mark of ['bold', 'italic', 'underline']) if (run[mark] !== undefined) wantBoolean(run, mark, where, report);
    if (run.shift !== undefined) wantOneOf(run, 'shift', where, report, TEXT_SHIFTS);
    if (run.link !== undefined) checkLink(run.link, at(where, 'link'), report);
    if (run.color !== undefined) wantColor(run, 'color', where, report);
  });
}

/**
 * The group an object is in: the id its members share. Class ink is drawn
 * all together and never picked up, so it is never in one.
 */
function checkGroup(o: Fields, path: string, report: Report): void {
  if (o.type === 'ink' && o.layer === 'class') {
    return report(at(path, 'group'), 'must not be given for ink on the class layer, which is never grouped');
  }
  wantString(o, 'group', path, report, false);
}

function checkObject(value: unknown, path: string, report: Report): void {
  if (!isFields(value)) return report(path, 'must be an object');
  wantString(value, 'id', path, report, false);
  wantString(value, 'type', path, report, false);
  wantOneOf(value, 'layer', path, report, LAYERS);
  wantNumber(value, 'z', path, report);
  if (value.hidden !== undefined) wantBoolean(value, 'hidden', path, report);
  if (value.locked !== undefined) wantBoolean(value, 'locked', path, report);
  if (value.group !== undefined) checkGroup(value, path, report);
  if (value.movedInClass !== undefined) checkOffset(value.movedInClass, at(path, 'movedInClass'), report);
  if (value.onTap !== undefined) checkTap(value.onTap, at(path, 'onTap'), report);
  if (value.jump !== undefined) checkJump(value.jump, at(path, 'jump'), report);
  if (value.link !== undefined) checkLink(value.link, at(path, 'link'), report);

  // A type from a newer build has no check of its own. It is kept and written
  // back, and never drawn.
  if (isObjectType(value.type)) CHECKS[value.type](value, path, report);
}

type KindCheck = (value: Fields, path: string, report: Report) => void;

/** The fields each kind of object has beyond those every object has. */
const CHECKS: Record<ObjectType, KindCheck> = {
  text(value, path, report) {
    wantNumber(value, 'x', path, report);
    wantNumber(value, 'y', path, report);
    wantNumber(value, 'width', path, report, { above: 0 });
    if (value.autoWidth !== undefined) wantBoolean(value, 'autoWidth', path, report);
    wantString(value, 'text', path, report);
    wantNumber(value, 'fontSize', path, report, { above: 0 });
    wantBoolean(value, 'bold', path, report);
    wantBoolean(value, 'italic', path, report);
    wantOneOf(value, 'align', path, report, TEXT_ALIGNMENTS);
    wantColor(value, 'color', path, report);
    if (value.runs !== undefined) checkRuns(value.runs, at(path, 'runs'), report);
    if (value.rotation !== undefined) checkRotation(value.rotation, at(path, 'rotation'), report);
  },
  shape(value, path, report) {
    wantOneOf(value, 'shape', path, report, SHAPE_KINDS);
    wantNumber(value, 'x', path, report);
    wantNumber(value, 'y', path, report);
    // A line's width and height are the offset to its far end, so they may be negative.
    const extent: NumberRule = value.shape === 'line' ? {} : { min: 0 };
    wantNumber(value, 'width', path, report, extent);
    wantNumber(value, 'height', path, report, extent);
    wantColor(value, 'fill', path, report, true);
    wantColor(value, 'stroke', path, report, true);
    wantNumber(value, 'strokeWidth', path, report, { min: 0 });
    if (value.label !== undefined) wantString(value, 'label', path, report);
    if (value.rotation !== undefined) {
      if (value.shape === 'line') report(at(path, 'rotation'), 'must not be given for a line, which is turned by moving its ends');
      else checkRotation(value.rotation, at(path, 'rotation'), report);
    }
  },
  ink(value, path, report) {
    wantColor(value, 'color', path, report);
    wantNumber(value, 'width', path, report, { above: 0 });
    checkPoints(value.points, at(path, 'points'), report);
    if (value.rotation !== undefined) {
      // Class ink is drawn all together and never picked up, so it is never turned.
      if (value.layer === 'class') report(at(path, 'rotation'), 'must not be given for ink on the class layer, which is never turned');
      else checkRotation(value.rotation, at(path, 'rotation'), report);
    }
  },
  image(value, path, report) {
    wantNumber(value, 'x', path, report);
    wantNumber(value, 'y', path, report);
    // A picture with no size could not be seen or picked up again.
    wantNumber(value, 'width', path, report, { above: 0 });
    wantNumber(value, 'height', path, report, { above: 0 });
    wantAsset(value, 'asset', path, report);
    if (value.rotation !== undefined) checkRotation(value.rotation, at(path, 'rotation'), report);
    if (value.flipHorizontal !== undefined) wantBoolean(value, 'flipHorizontal', path, report);
    if (value.flipVertical !== undefined) wantBoolean(value, 'flipVertical', path, report);
    if (value.crop !== undefined) checkCrop(value.crop, at(path, 'crop'), report);
  },
  polygon(value, path, report) {
    checkCorners(value.points, at(path, 'points'), report);
    wantColor(value, 'fill', path, report, true);
    wantColor(value, 'stroke', path, report, true);
    wantNumber(value, 'strokeWidth', path, report, { min: 0 });
    if (value.rotation !== undefined) checkRotation(value.rotation, at(path, 'rotation'), report);
  },
};

/** How far past the picture's far edge a crop may end: what adding two fractions can be out by, and no more. */
const FRACTIONS_OUT_BY = 1e-9;

/** The part of a picture that shows, as fractions of the whole: within it, and of some size. */
function checkCrop(value: unknown, path: string, report: Report): void {
  if (!isFields(value)) return report(path, 'must be an object');
  wantNumber(value, 'x', path, report, { min: 0 });
  wantNumber(value, 'y', path, report, { min: 0 });
  wantNumber(value, 'width', path, report, { above: 0 });
  wantNumber(value, 'height', path, report, { above: 0 });
  const past = (from: unknown, size: unknown): boolean => Number(from) + Number(size) > 1 + FRACTIONS_OUT_BY;
  if (past(value.x, value.width) || past(value.y, value.height)) report(path, 'must lie within the picture, which is 1 across and 1 down');
}

/** The path of a file kept inside the lesson file: straight inside `assets/`, and nowhere else. */
function wantAsset(o: Fields, key: string, path: string, report: Report): void {
  if (!isAssetPath(o[key])) report(at(path, key), 'must be a file inside assets/');
}

function checkBackground(value: unknown, path: string, report: Report): void {
  if (value === null) return;
  if (!isFields(value)) return report(path, 'must be an object, or null for a blank page');
  wantAsset(value, 'asset', path, report);
  wantNumber(value, 'pdfPage', path, report, { integer: true, min: 1 });
}

function checkPage(value: unknown, path: string, report: Report): void {
  if (!isFields(value)) return report(path, 'must be an object');
  wantString(value, 'id', path, report, false);

  const size = value.size;
  const sizeOk =
    Array.isArray(size) &&
    size.length === 2 &&
    size.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
  if (!sizeOk) report(at(path, 'size'), 'must be [width, height], both more than 0');

  checkBackground(value.background, at(path, 'background'), report);

  const objects = value.objects;
  if (!Array.isArray(objects)) report(at(path, 'objects'), 'must be a list');
  else objects.forEach((object, i) => checkObject(object, at(at(path, 'objects'), i), report));
}

/** Pages and objects share one set of ids across the lesson. */
function checkUniqueIds(pages: unknown[], pathOf: (index: number) => string, report: Report): void {
  const seen = new Map<string, string>();
  const visit = (item: unknown, path: string): void => {
    if (!isFields(item) || typeof item.id !== 'string' || item.id === '') return;
    const first = seen.get(item.id);
    if (first === undefined) seen.set(item.id, path || 'the page');
    else report(at(path, 'id'), `"${item.id}" is already used by ${first}`);
  };
  pages.forEach((page, i) => {
    const path = pathOf(i);
    visit(page, path);
    if (!isFields(page)) return;
    if (Array.isArray(page.objects)) {
      page.objects.forEach((object, j) => visit(object, at(at(path, 'objects'), j)));
    }
  });
}

function collect<T>(value: unknown, check: (report: Report) => void): Validation<T> {
  const issues: Issue[] = [];
  check((path, message) => issues.push({ path, message }));
  return issues.length === 0 ? { ok: true, value: value as T } : { ok: false, issues };
}

/**
 * Checks a whole lesson against the current format. It never changes or copies
 * the value, so fields this build does not know stay in place.
 */
export function validateLesson(value: unknown): Validation<Lesson> {
  return collect(value, (report) => {
    if (!isFields(value)) return report('', 'must be an object');
    if (value.format !== FORMAT) report('format', `must be "${FORMAT}"`);
    wantNumber(value, 'formatVersion', '', report, { integer: true, min: 1 });
    wantString(value, 'title', '', report);

    const pages = value.pages;
    if (!Array.isArray(pages) || pages.length === 0) {
      return report('pages', 'must be a list with at least one page');
    }
    pages.forEach((page, i) => checkPage(page, at('pages', i), report));
    checkUniqueIds(pages, (i) => at('pages', i), report);
  });
}

/** Checks one page on its own, including that its ids do not repeat. */
export function validatePage(value: unknown): Validation<Page> {
  return collect(value, (report) => {
    checkPage(value, '', report);
    checkUniqueIds([value], () => '', report);
  });
}

/** Checks one object on its own. */
export function validateObject(value: unknown): Validation<LessonObject> {
  return collect(value, (report) => checkObject(value, '', report));
}
