import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Zippable } from 'fflate';
import { namedAssets } from './assets';
import { LessonFormatError } from './errors';
import { parseLesson, serializeLesson } from './lesson-json';
import type { OpenedLesson } from './lesson-json';
import type { Lesson } from './types';

/**
 * A `.op` file is a zip holding `lesson.json` and the assets it refers to:
 *
 *   energy-transfer.op
 *   ├── lesson.json
 *   └── assets/
 *       ├── <sha256>.pdf
 *       └── <sha256>.png
 */
const LESSON_ENTRY = 'lesson.json';
const ASSET_DIR = 'assets/';

/** Every entry gets this timestamp, so saving the same lesson gives the same bytes. */
const ENTRY_TIME = new Date(1980, 0, 1);

/** Asset bytes by their path inside the lesson file, such as `assets/<sha256>.pdf`. */
export type AssetMap = Map<string, Uint8Array>;

/** A lesson and its assets, as held in memory. */
export interface LessonFile {
  lesson: Lesson;
  assets: AssetMap;
}

export interface OpenedLessonFile extends OpenedLesson {
  assets: AssetMap;
}

function notALesson(detail: string): LessonFormatError {
  return new LessonFormatError('not-a-lesson', `This file is not an OpenPresent lesson (${detail}).`);
}

/**
 * The lesson inside the bytes of a `.op` file, with what was unpacked to
 * find it.
 *
 * @param justTheLesson true to unpack `lesson.json` and nothing else
 */
function lessonIn(bytes: Uint8Array, justTheLesson: boolean): { opened: OpenedLesson; entries: Record<string, Uint8Array> } {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, justTheLesson ? { filter: (entry) => entry.name === LESSON_ENTRY } : undefined);
  } catch {
    throw notALesson('it is not a zip archive');
  }

  const jsonBytes = entries[LESSON_ENTRY];
  if (!jsonBytes) throw notALesson('there is no lesson.json inside');

  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(jsonBytes));
  } catch {
    throw notALesson('its lesson.json cannot be read');
  }
  return { opened: parseLesson(raw), entries };
}

/**
 * Opens the lesson in the bytes of a `.op` file and leaves the files it
 * carries packed: its PDFs and pictures. For whoever needs to know what a
 * lesson file is before deciding to open it, as the library does of every
 * lesson file in its folder. It says nothing of files that are missing.
 */
export function readLessonAlone(bytes: Uint8Array): OpenedLesson {
  return lessonIn(bytes, true).opened;
}

/** Opens the bytes of a `.op` file. */
export function readLessonFile(bytes: Uint8Array): OpenedLessonFile {
  const { opened, entries } = lessonIn(bytes, false);

  const assets: AssetMap = new Map();
  for (const [name, data] of Object.entries(entries)) {
    if (name.startsWith(ASSET_DIR) && !name.endsWith('/')) assets.set(name, data);
  }

  const warnings = [...opened.warnings];
  for (const { path, usedAs } of namedAssets(opened.lesson)) {
    if (assets.has(path)) continue;
    warnings.push(`${usedAs === 'background' ? 'A page background' : 'A picture'} (${path}) is missing from this lesson file.`);
  }

  return { ...opened, warnings, assets };
}

/**
 * The bytes of a `.op` file. Only assets the lesson still refers to are
 * written, so a PDF whose pages have all been deleted, or a picture that has been, does not stay in the file.
 */
export function writeLessonFile(file: LessonFile): Uint8Array {
  const json = serializeLesson(file.lesson);
  const zippable: Zippable = {
    [LESSON_ENTRY]: [strToU8(json), { level: 6, mtime: ENTRY_TIME }],
  };
  for (const path of [...file.assets.keys()].sort()) {
    const data = file.assets.get(path);
    // Search the whole document, not just the fields this build knows, so an
    // asset referred to by a newer build's field is kept too.
    if (!data || !json.includes(JSON.stringify(path))) continue;
    // PDFs and images are already compressed. Store them as they are.
    zippable[path] = [data, { level: 0, mtime: ENTRY_TIME }];
  }
  return zipSync(zippable);
}

/**
 * Adds a file to a lesson's assets and returns its path, to be used as a
 * page's `background.asset` or a picture's `asset`. The name is a hash of the
 * contents, so adding the same file twice stores it once.
 */
export async function addAsset(assets: AssetMap, bytes: Uint8Array, extension: string): Promise<string> {
  const ext = extension.replace(/^\./, '').toLowerCase();
  if (!/^[a-z0-9]+$/.test(ext)) throw new Error(`"${extension}" is not a usable file extension.`);

  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const path = `${ASSET_DIR}${hash}.${ext}`;
  if (!assets.has(path)) assets.set(path, bytes);
  return path;
}
