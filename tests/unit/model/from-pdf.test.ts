import { describe, expect, it } from 'vitest';
import { addAsset, readLessonFile, validateLesson, writeLessonFile } from '../../../src/format';
import type { AssetMap } from '../../../src/format';
import { lessonFromPdf, titleFromFileName } from '../../../src/model';
import { buildPdf } from '../../helpers/minimal-pdf';

describe('titleFromFileName', () => {
  it('drops the extension', () => {
    expect(titleFromFileName('Energy Transfer.pdf')).toBe('Energy Transfer');
    expect(titleFromFileName('NOTES.PDF')).toBe('NOTES');
  });

  it('keeps dots that are part of the name', () => {
    expect(titleFromFileName('Unit 3.2 notes.pdf')).toBe('Unit 3.2 notes');
  });

  it('keeps a name with no extension', () => {
    expect(titleFromFileName('worksheet')).toBe('worksheet');
  });

  it('falls back when nothing is left', () => {
    expect(titleFromFileName('.pdf')).toBe('Untitled Lesson');
    expect(titleFromFileName('')).toBe('Untitled Lesson');
  });
});

describe('lessonFromPdf', () => {
  const asset = 'assets/abc123.pdf';
  const sizes = [
    [612, 792],
    [792, 612],
    [595.276, 841.89],
  ] as const;

  it('makes one page for each PDF page, in order', () => {
    const lesson = lessonFromPdf('Waves', asset, sizes);
    expect(lesson.title).toBe('Waves');
    expect(lesson.pages.map((page) => page.id)).toEqual(['p1', 'p2', 'p3']);
    expect(lesson.pages.map((page) => page.background)).toEqual([
      { asset, pdfPage: 1 },
      { asset, pdfPage: 2 },
      { asset, pdfPage: 3 },
    ]);
  });

  it('gives each page the exact size of its PDF page', () => {
    const lesson = lessonFromPdf('Waves', asset, sizes);
    expect(lesson.pages.map((page) => page.size)).toEqual([
      [612, 792],
      [792, 612],
      [595.276, 841.89],
    ]);
  });

  it('starts every page with nothing on it', () => {
    const lesson = lessonFromPdf('Waves', asset, sizes);
    for (const page of lesson.pages) {
      expect(page.objects).toEqual([]);
      expect(page.classInk).toEqual([]);
    }
    expect(lesson.pages[0]!.objects).not.toBe(lesson.pages[1]!.objects);
  });

  it('is a valid lesson', () => {
    expect(validateLesson(lessonFromPdf('Waves', asset, sizes))).toMatchObject({ ok: true });
  });

  it('refuses a PDF with no pages', () => {
    expect(() => lessonFromPdf('Waves', asset, [])).toThrow();
  });

  it('saves with the original PDF inside, and reopens unchanged', async () => {
    const pdf = buildPdf([
      { width: 612, height: 792 },
      { width: 792, height: 612 },
    ]);
    const assets: AssetMap = new Map();
    const path = await addAsset(assets, pdf, 'pdf');
    const lesson = lessonFromPdf('Waves', path, [
      [612, 792],
      [792, 612],
    ]);

    const opened = readLessonFile(writeLessonFile({ lesson, assets }));

    expect(opened.lesson).toEqual(lesson);
    expect(opened.warnings).toEqual([]);
    // One PDF for both pages, byte for byte the file that was imported.
    expect(opened.assets.size).toBe(1);
    expect(opened.assets.get(path)).toEqual(pdf);
  });
});
