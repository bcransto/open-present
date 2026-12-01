export interface PdfPageSpec {
  width: number;
  height: number;
  /** How light the page's rectangle is, from 0 (black) to 1 (white). Defaults to 0.9. */
  gray?: number;
  /**
   * A line of black 48-point Helvetica, in plain ASCII without brackets. Its
   * baseline starts 90 points from the left, halfway down the page. The font is
   * not embedded, as in many real PDFs.
   */
  text?: string;
}

/**
 * The bytes of a small, valid PDF with the given pages. Each page has one grey
 * rectangle, inset one inch from every edge, on a white background.
 */
export function buildPdf(pages: readonly PdfPageSpec[]): Uint8Array {
  const firstPage = 3;
  const kids = pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ');
  // The font, when any page has text, is the last object, after every page.
  const font = firstPage + pages.length * 2;

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
  ];
  pages.forEach(({ width, height, gray = 0.9, text }, i) => {
    let content = `${gray} g\n72 72 ${width - 144} ${height - 144} re\nf\n`;
    if (text !== undefined) content += `0 g\nBT\n/F1 48 Tf\n90 ${height / 2} Td\n(${text}) Tj\nET\n`;
    const resources = text === undefined ? '<< >>' : `<< /Font << /F1 ${font} 0 R >> >>`;
    const contents = firstPage + i * 2 + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents ${contents} 0 R /Resources ${resources} >>`,
      `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    );
  });
  if (pages.some((page) => page.text !== undefined)) {
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  }

  // Everything is ASCII, so string offsets are byte offsets.
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

/**
 * A PDF of `pageCount` identical pages. The version 1 fixture holds the
 * default one, so its bytes must never change.
 */
export function minimalPdf(width = 612, height = 792, pageCount = 1): Uint8Array {
  return buildPdf(Array.from({ length: pageCount }, () => ({ width, height })));
}
