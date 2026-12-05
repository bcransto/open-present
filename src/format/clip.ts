import { LessonFormatError } from './errors';
import { parseLesson, serializeLesson } from './lesson-json';
import type { Lesson, LessonObject, Page } from './types';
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
 * A change to what a clip holds follows the format's own rule. A new
 * optional field beside `lesson` does not move `CLIP_VERSION`, and a build
 * that does not know it passes it over. A change of shape does.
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
 * A clip of these objects, which are on this page. Neither is altered: the
 * clip holds the very same objects, and is not to be altered either.
 */
export function clipOf(page: Page, objects: readonly LessonObject[]): Clip {
  const held: Page = { id: page.id, size: [page.size[0], page.size[1]], background: null, objects: [...objects] };
  const lesson: Lesson = { format: FORMAT, formatVersion: FORMAT_VERSION, title: '', pages: [held] };
  return { format: CLIP_FORMAT, formatVersion: CLIP_VERSION, lesson };
}

/** The objects a clip holds, in the order they were put in it. */
export function clipObjects(clip: Clip): readonly LessonObject[] {
  // A clip has been checked to hold exactly one page.
  return clip.lesson.pages[0]!.objects;
}

/** The text a clip goes on the clipboard as. Refuses, as saving a lesson does, to write what would not open again. */
export function serializeClip(clip: Clip): string {
  // The lesson is written by the lesson's own writer, which checks it first.
  return `{"format":${JSON.stringify(clip.format)},"formatVersion":${clip.formatVersion},"lesson":${serializeLesson(clip.lesson)}}`;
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
    return { ok: true, clip: { format: CLIP_FORMAT, formatVersion: version, lesson: opened.lesson } };
  } catch (error) {
    if (!(error instanceof LessonFormatError)) throw error;
    return { ok: false, why: error.code === 'too-new' ? 'too-new' : 'invalid' };
  }
}
