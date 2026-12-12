import { assetsOf } from './assets';
import { fromBase64, isBase64, toBase64 } from './base64';
import { LessonFormatError } from './errors';
import type { AssetMap } from './lesson-file';
import { parseLesson, serializeLesson } from './lesson-json';
import type { Lesson, LessonObject, Page } from './types';
import { isAssetPath } from './validate';
import { FORMAT, FORMAT_VERSION } from './version';

/**
 * A clip: what copying objects puts on the clipboard, and what pasting reads
 * from it. It is saved data like a lesson file. Another window reads it, and
 * so in time will another version of the app, so it has a name and a version
 * of its own and is checked on the way in.
 *
 * Inside it is an ordinary lesson of one page, which holds the objects that
 * were copied, as they were. So a clip is written and read by the code that
 * writes and reads a lesson: what a file may hold a clip may hold, a lesson
 * of an older version is brought up to date the same way, and nothing reaches
 * a page from the clipboard that opening a file would have refused.
 *
 * Beside the lesson are the files its objects need, which are a picture's
 * file today: so a picture pasted into another lesson arrives with its file.
 * A lesson file keeps them beside `lesson.json` in the same way.
 *
 * A change to what a clip holds follows the format's own rule. A new
 * optional field beside `lesson` does not move `CLIP_VERSION`, and a build
 * that does not know it passes it over. A change of shape does. `assets` is
 * such a field: a build from before pictures does not know the picture
 * either, and pastes neither.
 */
export interface Clip {
  format: typeof CLIP_FORMAT;
  formatVersion: number;
  /**
   * A lesson of exactly one page, with no title and no background. The page
   * is the size of the one the objects were copied from, and has its id,
   * which none of them can share.
   */
  lesson: Lesson;
  /**
   * The files the objects need, each under its path in the lesson it came
   * from, such as `assets/<sha256>.png`, as base64. Only files an object in
   * the clip names, each once. Absent when they need none, so a clip of
   * objects with no files is written exactly as it was before this field.
   */
  assets?: Record<string, string>;
}

/** The `format` field every clip carries. */
export const CLIP_FORMAT = 'openpresent-clip';

/** The newest clip this build reads and writes. Always an integer. */
export const CLIP_VERSION = 1;

/**
 * The type a clip goes on the clipboard as. It is the app's own, so nothing
 * else takes a clip for text, and the app takes nothing else for a clip.
 */
export const CLIP_TYPE = 'application/x-openpresent-clip';

/** Why some text could not be read as a clip. */
export type ClipRefusal =
  /** Not a clip at all: something else was on the clipboard. */
  | 'not-a-clip'
  /** A clip that breaks its own rules, or holds what no lesson may. */
  | 'invalid'
  /** A clip, or a lesson inside one, written by a newer build in a shape this one cannot trust. */
  | 'too-new';

export type ReadClip = { ok: true; clip: Clip } | { ok: false; why: ClipRefusal };

/**
 * A clip of these objects, which are on this page, with the files they need.
 * Neither is altered: the clip holds the very same objects, and is not to be
 * altered either.
 *
 * @param assets the files of the lesson the objects are in. A file an object
 *   names that is not there is left out, as it is missing from the lesson.
 */
export function clipOf(page: Page, objects: readonly LessonObject[], assets: AssetMap): Clip {
  const held: Page = { id: page.id, size: [page.size[0], page.size[1]], background: null, objects: [...objects] };
  const lesson: Lesson = { format: FORMAT, formatVersion: FORMAT_VERSION, title: '', pages: [held] };
  const files: Record<string, string> = {};
  for (const path of objects.flatMap(assetsOf)) {
    const bytes = assets.get(path);
    if (bytes && !Object.hasOwn(files, path)) files[path] = toBase64(bytes);
  }
  const clip: Clip = { format: CLIP_FORMAT, formatVersion: CLIP_VERSION, lesson };
  return Object.keys(files).length > 0 ? { ...clip, assets: files } : clip;
}

/** The page a clip holds its objects on: the size of the page they were copied from, with each where it was there. */
export function clipPage(clip: Clip): Page {
  // A clip has been checked to hold exactly one page.
  return clip.lesson.pages[0]!;
}

/** The objects a clip holds, in the order they were put in it. */
export function clipObjects(clip: Clip): readonly LessonObject[] {
  return clipPage(clip).objects;
}

/**
 * The files a clip brings with it, by the paths its objects name them by: to
 * be added to the lesson the objects are pasted into, where it does not hold
 * them already. Only what an object in the clip names is given, whatever
 * else the clip was made to carry.
 */
export function clipAssets(clip: Clip): AssetMap {
  const files: AssetMap = new Map();
  for (const path of clipObjects(clip).flatMap(assetsOf)) {
    const text = clip.assets?.[path];
    if (text !== undefined && !files.has(path)) files.set(path, fromBase64(text));
  }
  return files;
}

/** The text a clip goes on the clipboard as. Refuses, as saving a lesson does, to write what would not open again. */
export function serializeClip(clip: Clip): string {
  // The lesson is written by the lesson's own writer, which checks it first.
  const files = clip.assets ? `,"assets":${JSON.stringify(clip.assets)}` : '';
  return `{"format":${JSON.stringify(clip.format)},"formatVersion":${clip.formatVersion},"lesson":${serializeLesson(clip.lesson)}${files}}`;
}

/** The files a clip says it carries, if they are set out as a clip's files are: paths inside `assets/`, each with base64. */
function readAssets(value: unknown): Record<string, string> | null {
  if (!isFields(value)) return null;
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(value)) {
    if (!isAssetPath(path) || typeof text !== 'string' || !isBase64(text)) return null;
    files[path] = text;
  }
  return files;
}

function isFields(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads the text of a clip. Whatever is on the clipboard that is not a clip
 * this build can use is refused, with the reason, and nothing is thrown for it.
 */
export function parseClip(text: string): ReadClip {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, why: 'not-a-clip' };
  }
  if (!isFields(raw) || raw.format !== CLIP_FORMAT) return { ok: false, why: 'not-a-clip' };

  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { ok: false, why: 'invalid' };
  if (version > CLIP_VERSION) return { ok: false, why: 'too-new' };

  try {
    const opened = parseLesson(raw.lesson);
    // A lesson from a newer build can be shown, but what its objects mean cannot be relied on.
    if (opened.readOnly) return { ok: false, why: 'too-new' };
    if (opened.lesson.pages.length !== 1) return { ok: false, why: 'invalid' };
    const clip: Clip = { format: CLIP_FORMAT, formatVersion: version, lesson: opened.lesson };
    if (raw.assets === undefined) return { ok: true, clip };
    const assets = readAssets(raw.assets);
    return assets ? { ok: true, clip: { ...clip, assets } } : { ok: false, why: 'invalid' };
  } catch (error) {
    if (!(error instanceof LessonFormatError)) throw error;
    return { ok: false, why: error.code === 'too-new' ? 'too-new' : 'invalid' };
  }
}
