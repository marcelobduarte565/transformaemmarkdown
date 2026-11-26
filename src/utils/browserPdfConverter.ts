import * as pdfjsLib from 'pdfjs-dist';
import {
  buildMarkdownFilename,
  computeMarkdownStats,
  formatPdfExtractionError,
  type ConversionOptions,
  type MarkdownStats,
} from './markdownHelpers';
import {
  countMeaningfulTextChars,
  extractMarkdownFromPdfPages,
  type RawPdfPage,
  type RawPdfTextItem,
} from './pdfMarkdownExtractor';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.min.mjs';
}

export class PdfWorkerLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfWorkerLoadError';
  }
}

export async function convertPdfInBrowser(
  file: File,
  targetFileName: string | undefined,
  options: ConversionOptions,
  onProgress?: (percent: number, label: string) => void
): Promise<{
  markdown: string;
  targetFileName: string;
  stats: MarkdownStats;
}> {
  const buffer = await file.arrayBuffer();
  const pdfBytes = new Uint8Array(buffer);

  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes,
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true,
    stopAtErrors: false,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (err: unknown) {
    const msg = (err as Error)?.message ?? '';
    if (/Setting up fake worker failed|Failed to fetch dynamically imported module|worker/i.test(msg)) {
      throw new PdfWorkerLoadError(msg);
    }
    throw new Error(formatPdfExtractionError(err));
  }

  try {
    const totalPages = doc.numPages;
    const pages: RawPdfPage[] = [];

    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const percent = Math.round((pageNum / Math.max(1, totalPages)) * 100);
      onProgress?.(percent, `Página ${pageNum} de ${totalPages}`);

      try {
        const page = await doc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const items: RawPdfTextItem[] = [];

        for (const rawItem of textContent.items) {
          if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
          const t = rawItem.transform ?? [1, 0, 0, 1, 0, 0];
          const computedHeight =
            rawItem.height > 0
              ? rawItem.height
              : Math.hypot(t[2] ?? 0, t[3] ?? 0) || 12;

          items.push({
            str: rawItem.str,
            x: t[4] ?? 0,
            y: t[5] ?? 0,
            width: rawItem.width ?? 0,
            height: computedHeight,
            fontName: rawItem.fontName,
            hasEOL: rawItem.hasEOL,
          });
        }

        const styles: Record<string, { fontFamily?: string }> = {};
        if (textContent.styles) {
          for (const [key, val] of Object.entries(textContent.styles)) {
            styles[key] = { fontFamily: val?.fontFamily };
          }
        }

        pages.push({ pageNumber: pageNum, items, styles });
        page.cleanup();
      } catch {
        // Keep extracting remaining pages if a single page has corrupt font/stream
        pages.push({ pageNumber: pageNum, items: [] });
      }
    }

    if (countMeaningfulTextChars(pages) === 0) {
      throw new Error(
        'Este PDF contém apenas imagens digitalizadas (sem camada de texto selecionável). A conversão direta sem API precisa de texto selecionável.'
      );
    }

    const markdown = extractMarkdownFromPdfPages(pages, file.name, options);
    if (!markdown.trim()) {
      throw new Error('Não foi possível extrair texto legível deste arquivo PDF.');
    }

    const finalFileName = targetFileName?.trim()
      ? buildMarkdownFilename(targetFileName.replace(/\.md$/i, ''))
      : buildMarkdownFilename(file.name);

    return {
      markdown,
      targetFileName: finalFileName,
      stats: computeMarkdownStats(markdown),
    };
  } finally {
    await doc.cleanup().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}
