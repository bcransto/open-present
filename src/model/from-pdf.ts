import { FORMAT, FORMAT_VERSION } from '../format';
import type { Lesson } from '../format';

/** A lesson title from a file name: `Energy Transfer.pdf` gives `Energy Transfer`. */
export function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^./\\]+$/, '').trim() || 'Untitled Lesson';
}

/**
 * A new lesson over a PDF: one lesson page for each PDF page, in order, each
 * the size of the PDF page it shows.
 *
 * @param asset the PDF's path inside the lesson file, from `addAsset`
 * @param pageSizes each PDF page's width and height in points, first page first
 */
export function lessonFromPdf(
  title: string,
  asset: string,
  pageSizes: ReadonlyArray<readonly [width: number, height: number]>,
): Lesson {
  if (pageSizes.length === 0) throw new Error('A PDF needs at least one page to make a lesson.');
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    title,
    pages: pageSizes.map(([width, height], index) => ({
      id: `p${index + 1}`,
      size: [width, height],
      background: { asset, pdfPage: index + 1 },
      objects: [],
      classInk: [],
    })),
  };
}
