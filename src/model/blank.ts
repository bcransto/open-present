import { FORMAT, FORMAT_VERSION } from '../format';
import type { LessonFile, Page } from '../format';

export type Orientation = 'portrait' | 'landscape';

/** US Letter in PDF points. */
export const LETTER: Readonly<Record<Orientation, readonly [number, number]>> = {
  portrait: [612, 792],
  landscape: [792, 612],
};

/** A page the shape of a classroom panel or a slide, 16 to 9: PowerPoint's own widescreen size, in points. */
export const WIDESCREEN: readonly [number, number] = [960, 540];

/** The sizes a blank page is offered. It can also be given any other, by typing one. */
export const PAGE_SIZES: ReadonlyArray<{ name: string; size: readonly [number, number] }> = [
  { name: 'Letter Portrait', size: LETTER.portrait },
  { name: 'Letter Landscape', size: LETTER.landscape },
  { name: 'Widescreen 16:9', size: WIDESCREEN },
];

/** The shortest a side of a page can be, in points: an inch. Any smaller and there is no room to work on it. */
export const SMALLEST_PAGE_SIDE = 72;
/** The longest a side of a page can be, in points: fifty inches. */
export const LARGEST_PAGE_SIDE = 3600;

/** An empty Letter page with no background. */
export function blankPage(id: string, orientation: Orientation): Page {
  const [width, height] = LETTER[orientation];
  return { id, size: [width, height], background: null, objects: [] };
}

/** A new lesson: one empty portrait page and no assets. It has a title only until it is saved, and then has its file's name. */
export function blankLesson(): LessonFile {
  return {
    lesson: {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      title: 'Untitled Lesson',
      pages: [blankPage('p1', 'portrait')],
    },
    assets: new Map(),
  };
}
