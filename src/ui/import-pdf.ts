import { addAsset } from '../format';
import type { AssetMap } from '../format';
import { lessonFromPdf, titleFromFileName } from '../model';
import { PdfError, measurePdf } from '../view/pdf';
import type { Session } from './session.svelte';

/**
 * Starts a new lesson from a PDF the teacher picked: one lesson page for each
 * PDF page. The PDF itself goes into the lesson's assets, unchanged. If the
 * file cannot be read, the open lesson stays as it is and a notice says why.
 */
export async function newLessonFromPdf(session: Session, file: File): Promise<void> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pageSizes = await measurePdf(bytes);
    const assets: AssetMap = new Map();
    const asset = await addAsset(assets, bytes, 'pdf');
    session.open({ lesson: lessonFromPdf(titleFromFileName(file.name), asset, pageSizes), assets });
  } catch (error) {
    if (!(error instanceof PdfError)) console.error(error);
    const reason = error instanceof PdfError ? error.message : 'This PDF could not be opened.';
    session.showNotice(`${file.name}: ${reason}`);
  }
}
