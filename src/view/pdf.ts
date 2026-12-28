import type { PDFDocumentProxy } from 'pdfjs-dist';
import { addAsset } from '../format';
import type { AssetMap, LessonFile } from '../format';
import { lessonFromPdf, titleFromFileName } from '../model';

export type { PDFDocumentProxy };

/** A PDF could not be opened. `message` is fit to show a teacher. */
export class PdfError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'PdfError';
  }
}

type PdfJs = typeof import('pdfjs-dist');

let library: Promise<PdfJs> | undefined;

/** PDF.js is large, so it is fetched the first time a PDF is used, not at startup. */
function loadPdfJs(): Promise<PdfJs> {
  library ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return library;
}

/** Where a folder of PDF.js data files is served from. vite.config.ts copies them there. */
function dataUrl(folder: string): string {
  return new URL(`${import.meta.env.BASE_URL}pdfjs/${folder}/`, document.baseURI).href;
}

function describe(error: unknown): PdfError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'PasswordException') {
    return new PdfError('This PDF is password-protected. Save a copy without the password and try again.', error);
  }
  if (name === 'InvalidPDFException') {
    return new PdfError('This file is not a PDF, or it is damaged.', error);
  }
  return new PdfError('This PDF could not be opened.', error);
}

/** Closes a PDF from `openPdf` and frees its worker and memory. */
function closePdf(pdf: PDFDocumentProxy): Promise<void> {
  return pdf.loadingTask.destroy();
}

/** Opens a PDF from its bytes. The caller must pass it to `closePdf` when done. */
async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  try {
    const pdfjs = await loadPdfJs();
    return await pdfjs.getDocument({
      // PDF.js hands its data to a worker, which leaves the original empty.
      // Give it a copy, because the lesson still needs these bytes to save.
      data: bytes.slice(),
      cMapUrl: dataUrl('cmaps'),
      standardFontDataUrl: dataUrl('standard_fonts'),
      wasmUrl: dataUrl('wasm'),
      iccUrl: dataUrl('iccs'),
    }).promise;
  } catch (error) {
    throw describe(error);
  }
}

/** The width and height of each page of a PDF, in points, first page first. */
async function measurePdf(bytes: Uint8Array): Promise<Array<[width: number, height: number]>> {
  const pdf = await openPdf(bytes);
  try {
    const sizes: Array<[number, number]> = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      // The viewport allows for a page that is stored rotated.
      const { width, height } = page.getViewport({ scale: 1 });
      sizes.push([width, height]);
    }
    return sizes;
  } catch (error) {
    throw describe(error);
  } finally {
    await closePdf(pdf);
  }
}

/**
 * A new lesson over a PDF: one lesson page for each page of the PDF, each the
 * size of the page it shows. The PDF itself goes into the lesson's assets,
 * unchanged, and the lesson is named after the file.
 *
 * @param fileName the PDF's file name, such as `Energy Transfer.pdf`
 */
export async function lessonFileFromPdf(fileName: string, bytes: Uint8Array): Promise<LessonFile> {
  const pageSizes = await measurePdf(bytes);
  const assets: AssetMap = new Map();
  const asset = await addAsset(assets, bytes, 'pdf');
  return { lesson: lessonFromPdf(titleFromFileName(fileName), asset, pageSizes), assets };
}

/**
 * The PDFs a lesson's pages are drawn from, each opened once and kept open.
 * An asset's path is a hash of its contents, so the path alone identifies it.
 */
export class PdfDocuments {
  #assets: AssetMap | null = null;
  #open = new Map<string, Promise<PDFDocumentProxy>>();

  /** Says which lesson's files are being drawn from. The PDFs of any other are let go. */
  use(assets: AssetMap): void {
    if (assets === this.#assets) return;
    this.clear();
    this.#assets = assets;
  }

  get(asset: string, bytes: Uint8Array): Promise<PDFDocumentProxy> {
    let pdf = this.#open.get(asset);
    if (!pdf) {
      pdf = openPdf(bytes);
      this.#open.set(asset, pdf);
      pdf.catch(() => {
        if (this.#open.get(asset) === pdf) this.#open.delete(asset);
      });
    }
    return pdf;
  }

  /** Closes every PDF and frees its memory. */
  clear(): void {
    for (const pdf of this.#open.values()) {
      pdf.then(closePdf).catch(() => {});
    }
    this.#open.clear();
    this.#assets = null;
  }
}
