import { FORMAT, FORMAT_VERSION } from '../format';
import type { LessonFile, Page } from '../format';

export type Orientation = 'portrait' | 'landscape';

/** US Letter in PDF points. */
export const LETTER: Readonly<Record<Orientation, readonly [number, number]>> = {
  portrait: [612, 792],
  landscape: [792, 612],
};

/** An empty Letter page with no background. */
export function blankPage(id: string, orientation: Orientation): Page {
  const [width, height] = LETTER[orientation];
  return { id, size: [width, height], background: null, objects: [], classInk: [] };
}

/** A new lesson: one empty portrait page and no assets. */
export function blankLesson(title = 'Untitled Lesson'): LessonFile {
  return {
    lesson: {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      title,
      pages: [blankPage('p1', 'portrait')],
    },
    assets: new Map(),
  };
}
