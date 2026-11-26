import type { ConversionOptions } from './markdownHelpers';

export interface RawPdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName?: string;
  hasEOL?: boolean;
}

export interface RawPdfPage {
  pageNumber: number;
  items: RawPdfTextItem[];
  styles?: Record<string, { fontFamily?: string }>;
}

interface ReconstructedLine {
  y: number;
  xStart: number;
  fontSize: number;
  text: string;
  cells: string[];
  isMonospace: boolean;
  isBoldLike: boolean;
}

const STANDALONE_PAGE_NUMBER_RE =
  /^(?:[-–—]\s*)?\d{1,4}(?:\s*[-–—])?$|^p[áa]gina\s+\d+(?:\s+de\s+\d+)?$/i;

export function countMeaningfulTextChars(pages: RawPdfPage[]): number {
  let count = 0;
  for (const page of pages) {
    for (const item of page.items) {
      if (!item.str) continue;
      count += item.str.replace(/\s+/g, '').length;
    }
  }
  return count;
}

function isMonospaceFont(fontFamily?: string, fontName?: string): boolean {
  if (fontFamily && fontFamily.toLowerCase().includes('monospace')) {
    return true;
  }
  if (!fontName) return false;
  return /mono|courier|consolas|menlo|fira.?code|jetbrains/i.test(fontName);
}

function isBoldFontName(fontName?: string): boolean {
  if (!fontName) return false;
  return /bold|black|heavy|semibold|demibold/i.test(fontName);
}

function computeMedianFontSize(lines: ReconstructedLine[]): number {
  const sizes: number[] = [];
  for (const line of lines) {
    if (line.text.trim().length < 3 || line.fontSize <= 0) continue;
    const weight = Math.min(20, Math.max(1, Math.round(line.text.length / 8)));
    for (let i = 0; i < weight; i += 1) {
      sizes.push(line.fontSize);
    }
  }
  if (sizes.length === 0) return 12;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)] || 12;
}

function reconstructPageLines(page: RawPdfPage): ReconstructedLine[] {
  const rawItems = page.items.filter((item) => item.str && item.str.trim().length > 0);
  if (rawItems.length === 0) return [];

  // Sort top-to-bottom (higher y first in PDF coordinate space), then left-to-right
  const sorted = [...rawItems].sort((a, b) => {
    const tol = Math.max(2, Math.min(a.height || 10, b.height || 10) * 0.45);
    if (Math.abs(a.y - b.y) > tol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const rows: RawPdfTextItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (!lastRow) {
      rows.push([item]);
      continue;
    }
    const refY = lastRow[0].y;
    const refH = lastRow[0].height || item.height || 10;
    const tol = Math.max(2.5, refH * 0.45);
    if (Math.abs(item.y - refY) <= tol) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  const lines: ReconstructedLine[] = [];
  const styles = page.styles ?? {};

  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);

    let fullText = '';
    const cells: string[] = [];
    let currentCell = '';

    let prevEndX: number | null = null;
    let totalHeight = 0;
    let heightWeight = 0;
    let monoChars = 0;
    let boldChars = 0;
    let totalChars = 0;

    for (const item of row) {
      const text = item.str;
      const trimmedLen = text.trim().length;
      const itemFontSize = item.height > 0 ? item.height : 12;

      if (trimmedLen > 0) {
        totalHeight += itemFontSize * trimmedLen;
        heightWeight += trimmedLen;
        totalChars += trimmedLen;
        const fam = item.fontName ? styles[item.fontName]?.fontFamily : undefined;
        if (isMonospaceFont(fam, item.fontName)) {
          monoChars += trimmedLen;
        }
        if (isBoldFontName(item.fontName)) {
          boldChars += trimmedLen;
        }
      }

      if (prevEndX !== null) {
        const gap = item.x - prevEndX;
        const avgCharW = itemFontSize * 0.48;
        const columnGapThreshold = Math.max(18, avgCharW * 4.5);
        const spaceGapThreshold = Math.max(1.2, itemFontSize * 0.18);

        if (gap >= columnGapThreshold && currentCell.trim().length > 0 && trimmedLen > 0) {
          cells.push(currentCell.trim());
          currentCell = text.trimStart();
          fullText += '  ' + text.trimStart();
        } else if (
          gap >= spaceGapThreshold &&
          fullText.length > 0 &&
          !fullText.endsWith(' ') &&
          !text.startsWith(' ')
        ) {
          fullText += ' ' + text;
          currentCell += ' ' + text;
        } else {
          fullText += text;
          currentCell += text;
        }
      } else {
        fullText += text;
        currentCell += text;
      }

      const itemWidth =
        item.width > 0 ? item.width : text.length * itemFontSize * 0.48;
      prevEndX = item.x + itemWidth;
    }

    if (currentCell.trim().length > 0) {
      cells.push(currentCell.trim());
    }

    const cleanedText = fullText.replace(/\s+/g, ' ').trim();
    if (!cleanedText) continue;

    lines.push({
      y: row[0].y,
      xStart: row[0].x,
      fontSize: heightWeight > 0 ? totalHeight / heightWeight : 12,
      text: cleanedText,
      cells,
      isMonospace: totalChars > 0 && monoChars / totalChars >= 0.7,
      isBoldLike: totalChars > 0 && boldChars / totalChars >= 0.7,
    });
  }

  // Filter obvious standalone page numbers at the very top or bottom of multi-page PDFs
  if (lines.length >= 3) {
    if (STANDALONE_PAGE_NUMBER_RE.test(lines[0].text)) {
      lines.shift();
    }
    if (lines.length >= 2 && STANDALONE_PAGE_NUMBER_RE.test(lines[lines.length - 1].text)) {
      lines.pop();
    }
  }

  return lines;
}

function detectHeadingPrefix(line: ReconstructedLine, bodyFontSize: number): string | null {
  const text = line.text.trim();
  if (!text || text.length > 150) return null;
  if (/^[•▪◦‣*-]\s+/.test(text)) return null;
  if (/[.,;]$/.test(text) && text.length > 60) return null;

  const ratio = line.fontSize / Math.max(6, bodyFontSize);
  if (ratio >= 1.45) return '# ';
  if (ratio >= 1.24) return '## ';
  if (ratio >= 1.1) return '### ';

  if (/^\d{1,3}[.)]\s+/.test(text)) return null;

  const isShortAcademicHeading =
    text.length <= 75 &&
    !text.endsWith('.') &&
    (line.isBoldLike ||
      /^(cap[íi]tulo|se[çc][ãa]o|resumo|abstract|introdu[çc][ãa]o|metodologia|resultados|discuss[ãa]o|conclus[ãa]o|considera[çc][õo]es\s+finais|refer[êe]ncias(?:\s+bibliogr[áa]ficas)?|anexo|ap[êe]ndice)\b/i.test(
        text
      ));

  if (isShortAcademicHeading && (line.isBoldLike || text === text.toUpperCase())) {
    return '## ';
  }
  return null;
}

function normalizeListItem(text: string): string | null {
  const bulletMatch = text.match(/^[•▪◦‣–—*-]\s+(.+)$/);
  if (bulletMatch) {
    return `- ${bulletMatch[1].trim()}`;
  }
  const orderedMatch = text.match(/^(\d{1,3})[.)]\s+(.+)$/);
  if (orderedMatch) {
    return `${orderedMatch[1]}. ${orderedMatch[2].trim()}`;
  }
  return null;
}

function mergeParagraphLines(lines: string[]): string {
  let out = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) {
      out = line;
      continue;
    }
    // Fix Portuguese/Latin hyphenated line breaks when next word starts lowercase
    if (/[a-zA-ZÀ-ÿ]-$/.test(out) && /^[a-zà-ÿ]/.test(line)) {
      out = out.slice(0, -1) + line;
    } else {
      out += ' ' + line;
    }
  }
  return out;
}

function formatGfmTable(rows: string[][]): string {
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount < 2) {
    return rows.map((r) => r.join(' · ')).join('\n');
  }

  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
  };

  const header = normalizeRow(rows[0]);
  const separator = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const body = rows.slice(1).map(normalizeRow);
  return [header, separator, ...body].join('\n');
}

function isLikelyTableLine(line: ReconstructedLine): boolean {
  if (line.cells.length < 2 || line.cells.length > 10) return false;
  // Avoid TOC entries with dot leaders like "1.1 Contexto ......... 14"
  if (/\.{4,}/.test(line.text)) return false;
  return true;
}

export function extractMarkdownFromPdfPages(
  pages: RawPdfPage[],
  fileName: string,
  options: ConversionOptions
): string {
  const pageLines = pages.map((page) => reconstructPageLines(page));
  const allLines = pageLines.flat();
  if (allLines.length === 0) {
    return '';
  }

  const bodyFontSize = computeMedianFontSize(allLines);
  const blocks: string[] = [];

  if (options.includeFrontmatter) {
    const cleanTitle =
      fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Documento';
    blocks.push(
      [
        '---',
        `title: "${cleanTitle.replace(/"/g, '\\"')}"`,
        `source_pdf: "${fileName.replace(/"/g, '\\"')}"`,
        `pages: ${pages.length}`,
        '---',
      ].join('\n')
    );
  }

  for (const lines of pageLines) {
    let i = 0;
    while (i < lines.length) {
      const curr = lines[i];

      // 1. Contiguous monospace code block
      if (options.extractCodeAndMath && curr.isMonospace) {
        const codeLines: string[] = [];
        while (i < lines.length && lines[i].isMonospace) {
          codeLines.push(lines[i].text);
          i += 1;
        }
        blocks.push(['```', ...codeLines, '```'].join('\n'));
        continue;
      }

      // 2. Contiguous multi-column table block (requires 2+ consecutive multi-cell lines)
      if (
        isLikelyTableLine(curr) &&
        i + 1 < lines.length &&
        isLikelyTableLine(lines[i + 1])
      ) {
        const tableRows: string[][] = [];
        while (i < lines.length && isLikelyTableLine(lines[i])) {
          tableRows.push(lines[i].cells);
          i += 1;
        }
        if (options.preserveTables) {
          blocks.push(formatGfmTable(tableRows));
        } else {
          blocks.push(tableRows.map((r) => `- ${r.join(' — ')}`).join('\n'));
        }
        continue;
      }

      // 3. Headings
      const headingPrefix = detectHeadingPrefix(curr, bodyFontSize);
      if (headingPrefix) {
        blocks.push(`${headingPrefix}${curr.text}`);
        i += 1;
        continue;
      }

      // 4. Bullet or numbered lists
      const listLine = normalizeListItem(curr.text);
      if (listLine) {
        const listItems: string[] = [listLine];
        i += 1;
        while (i < lines.length) {
          const next = lines[i];
          const nextList = normalizeListItem(next.text);
          if (nextList) {
            listItems.push(nextList);
            i += 1;
          } else {
            break;
          }
        }
        blocks.push(listItems.join('\n'));
        continue;
      }

      // 5. Flowing body paragraph
      const paraLines: string[] = [curr.text];
      let prevLine = curr;
      i += 1;
      while (i < lines.length) {
        const next = lines[i];
        if (options.extractCodeAndMath && next.isMonospace) break;
        if (detectHeadingPrefix(next, bodyFontSize)) break;
        if (normalizeListItem(next.text)) break;
        if (
          isLikelyTableLine(next) &&
          i + 1 < lines.length &&
          isLikelyTableLine(lines[i + 1])
        ) {
          break;
        }

        const verticalGap = prevLine.y - next.y;
        const maxSameParaGap = Math.max(prevLine.fontSize * 1.85, 22);
        if (verticalGap > maxSameParaGap) {
          break;
        }

        paraLines.push(next.text);
        prevLine = next;
        i += 1;
      }

      blocks.push(mergeParagraphLines(paraLines));
    }
  }

  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
