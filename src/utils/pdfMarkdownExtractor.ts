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

interface LineSegment {
  text: string;
  x0: number;
  x1: number;
}

interface ReconstructedLine {
  y: number;
  xStart: number;
  fontSize: number;
  text: string;
  /** Trechos da linha separados por espaços largos, com posição horizontal (usado para tabelas). */
  segments: LineSegment[];
  isMonospace: boolean;
  isBoldLike: boolean;
}

function itemWidthOf(item: RawPdfTextItem): number {
  const fontSize = item.height > 0 ? item.height : 12;
  return item.width > 0 ? item.width : item.str.length * fontSize * 0.48;
}

interface ColumnSplit {
  gutterLeft: number;
  gutterRight: number;
}

/**
 * Detecta uma calha vertical vazia entre duas colunas de texto corrido.
 * Retorna null para páginas de uma coluna ou quando o "vão" parece ser de uma tabela.
 */
function detectTwoColumnSplit(items: RawPdfTextItem[]): ColumnSplit | null {
  if (items.length < 8) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x);
    maxX = Math.max(maxX, item.x + itemWidthOf(item));
  }
  const pageWidth = maxX - minX;
  if (!(pageWidth > 150)) return null;

  const BIN = 2;
  const binCount = Math.ceil(pageWidth / BIN) + 1;
  const coverage = new Array<number>(binCount).fill(0);
  for (const item of items) {
    const b0 = Math.max(0, Math.floor((item.x - minX) / BIN));
    const b1 = Math.min(binCount - 1, Math.floor((item.x + itemWidthOf(item) - minX) / BIN));
    for (let b = b0; b <= b1; b += 1) coverage[b] += 1;
  }

  // Itens que atravessam a calha (título, cabeçalho, número de página) são tolerados.
  const allowedCrossings = Math.max(2, Math.floor(items.length * 0.06));
  const searchStart = Math.floor((pageWidth * 0.3) / BIN);
  const searchEnd = Math.ceil((pageWidth * 0.7) / BIN);

  let bestStart = -1;
  let bestLen = 0;
  let runStart = -1;
  for (let b = searchStart; b <= searchEnd + 1; b += 1) {
    const empty = b <= searchEnd && coverage[b] <= allowedCrossings;
    if (empty && runStart < 0) runStart = b;
    if (!empty && runStart >= 0) {
      const len = b - runStart;
      if (len > bestLen) {
        bestLen = len;
        bestStart = runStart;
      }
      runStart = -1;
    }
  }
  if (bestLen * BIN < 8) return null;

  const gutterLeft = minX + bestStart * BIN;
  const gutterRight = minX + (bestStart + bestLen) * BIN;

  const left = items.filter((i) => i.x + itemWidthOf(i) <= gutterLeft + BIN);
  const right = items.filter((i) => i.x >= gutterRight - BIN);

  // Cada coluna precisa parecer texto corrido, não a coluna de uma tabela.
  const looksLikeProseColumn = (col: RawPdfTextItem[], colStart: number, colEnd: number) => {
    const rowsByY = new Map<number, { chars: number; maxX: number }>();
    for (const item of col) {
      const key = Math.round(item.y / 3);
      const row = rowsByY.get(key) ?? { chars: 0, maxX: -Infinity };
      row.chars += item.str.trim().length;
      row.maxX = Math.max(row.maxX, item.x + itemWidthOf(item));
      rowsByY.set(key, row);
    }
    const rows = [...rowsByY.values()];
    if (rows.length < 3) return false;
    const colWidth = colEnd - colStart;
    if (colWidth < pageWidth * 0.25) return false;
    const avgChars = rows.reduce((s, r) => s + r.chars, 0) / rows.length;
    // Texto justificado ou alinhado à esquerda: boa parte das linhas chega perto da borda da coluna.
    const fullRows = rows.filter((r) => r.maxX >= colEnd - colWidth * 0.15).length;
    return avgChars >= 25 && fullRows / rows.length >= 0.4;
  };

  const leftEnd = Math.max(...left.map((i) => i.x + itemWidthOf(i)), -Infinity);
  const rightEnd = Math.max(...right.map((i) => i.x + itemWidthOf(i)), -Infinity);
  if (!looksLikeProseColumn(left, minX, leftEnd)) return null;
  if (!looksLikeProseColumn(right, gutterRight, rightEnd)) return null;

  return { gutterLeft, gutterRight };
}

/**
 * Ordena os itens da página em grupos de leitura: em páginas de duas colunas,
 * a coluna esquerda inteira vem antes da direita, e elementos de largura total
 * (título, resumo, cabeçalho) ficam na posição vertical em que aparecem.
 */
function splitIntoReadingGroups(items: RawPdfTextItem[]): RawPdfTextItem[][] {
  const split = detectTwoColumnSplit(items);
  if (!split) return [items];

  const mid = (split.gutterLeft + split.gutterRight) / 2;
  const spanning: RawPdfTextItem[] = [];
  const left: RawPdfTextItem[] = [];
  const right: RawPdfTextItem[] = [];
  for (const item of items) {
    const x1 = item.x + itemWidthOf(item);
    if (item.x < mid && x1 > mid) spanning.push(item);
    else if (x1 <= mid) left.push(item);
    else right.push(item);
  }

  // Agrupa os itens de largura total em faixas horizontais (de cima para baixo).
  const spanRows: RawPdfTextItem[][] = [];
  for (const item of [...spanning].sort((a, b) => b.y - a.y)) {
    const last = spanRows[spanRows.length - 1];
    const tol = Math.max(2.5, (item.height || 10) * 0.45);
    if (last && Math.abs(last[0].y - item.y) <= tol) last.push(item);
    else spanRows.push([item]);
  }

  const groups: RawPdfTextItem[][] = [];
  let remainingLeft = left;
  let remainingRight = right;
  for (const row of spanRows) {
    const rowY = Math.min(...row.map((i) => i.y));
    const tol = Math.max(2.5, (row[0].height || 10) * 0.45);
    const leftAbove = remainingLeft.filter((i) => i.y > rowY + tol);
    const rightAbove = remainingRight.filter((i) => i.y > rowY + tol);
    if (leftAbove.length) groups.push(leftAbove);
    if (rightAbove.length) groups.push(rightAbove);
    remainingLeft = remainingLeft.filter((i) => i.y <= rowY + tol);
    remainingRight = remainingRight.filter((i) => i.y <= rowY + tol);
    groups.push(row);
  }
  if (remainingLeft.length) groups.push(remainingLeft);
  if (remainingRight.length) groups.push(remainingRight);
  return groups;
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

  const styles = page.styles ?? {};
  const lines = splitIntoReadingGroups(rawItems).flatMap((group) =>
    groupItemsIntoLines(group, styles)
  );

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

function groupItemsIntoLines(
  rawItems: RawPdfTextItem[],
  styles: Record<string, { fontFamily?: string }>
): ReconstructedLine[] {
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

  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);

    let fullText = '';
    const segments: LineSegment[] = [];
    let current: LineSegment | null = null;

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
      const itemEnd = item.x + itemWidthOf(item);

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

      if (prevEndX !== null && current) {
        const gap = item.x - prevEndX;
        // Um espaço bem maior que o de palavra (≈ 2 espaços) separa possíveis células.
        // Se é tabela ou não, quem decide é o alinhamento entre linhas (detectTableAt).
        const segmentGapThreshold = Math.max(6, itemFontSize * 0.75);
        const spaceGapThreshold = Math.max(1.2, itemFontSize * 0.18);

        if (gap >= segmentGapThreshold && trimmedLen > 0) {
          segments.push(current);
          current = { text: text.trim(), x0: item.x, x1: itemEnd };
          fullText += ' ' + text.trimStart();
        } else {
          const needsSpace =
            gap >= spaceGapThreshold && !fullText.endsWith(' ') && !text.startsWith(' ');
          fullText += (needsSpace ? ' ' : '') + text;
          current.text = (current.text + (needsSpace ? ' ' : '') + text).trim();
          current.x1 = Math.max(current.x1, itemEnd);
        }
      } else {
        fullText += text;
        current = { text: text.trim(), x0: item.x, x1: itemEnd };
      }

      prevEndX = itemEnd;
    }

    if (current && current.text.trim().length > 0) {
      segments.push(current);
    }

    const cleanedText = fullText.replace(/\s+/g, ' ').trim();
    if (!cleanedText) continue;

    lines.push({
      y: row[0].y,
      xStart: row[0].x,
      fontSize: heightWeight > 0 ? totalHeight / heightWeight : 12,
      text: cleanedText,
      segments: segments.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() })),
      isMonospace: totalChars > 0 && monoChars / totalChars >= 0.7,
      isBoldLike: totalChars > 0 && boldChars / totalChars >= 0.7,
    });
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

function isTableCandidateLine(line: ReconstructedLine): boolean {
  if (line.segments.length < 2 || line.segments.length > 10) return false;
  // Avoid TOC entries with dot leaders like "1.1 Contexto ......... 14"
  if (/\.{4,}/.test(line.text)) return false;
  return true;
}

/**
 * Tenta montar uma tabela a partir da linha `start`. Só aceita quando os trechos
 * de 2+ linhas consecutivas caem nas mesmas faixas horizontais (colunas). Texto
 * corrido não passa: as posições das palavras variam e as faixas se fundem numa só.
 */
function detectTableAt(
  lines: ReconstructedLine[],
  start: number
): { rows: string[][]; endIndex: number } | null {
  let end = start;
  while (end < lines.length && isTableCandidateLine(lines[end])) {
    if (end > start) {
      const gap = lines[end - 1].y - lines[end].y;
      if (gap < 0 || gap > Math.max(lines[end - 1].fontSize * 3, 30)) break;
    }
    end += 1;
  }

  for (let stop = end; stop - start >= 2; stop -= 1) {
    const block = lines.slice(start, stop);
    const intervals = block
      .flatMap((l) => l.segments.map((seg) => ({ x0: seg.x0, x1: seg.x1 })))
      .sort((p, q) => p.x0 - q.x0);

    const columns: { x0: number; x1: number }[] = [];
    for (const iv of intervals) {
      const last = columns[columns.length - 1];
      if (last && iv.x0 <= last.x1 + 2) last.x1 = Math.max(last.x1, iv.x1);
      else columns.push({ ...iv });
    }
    if (columns.length < 2 || columns.length > 10) continue;

    // Texto justificado esticado: os espaços entre palavras de uma mesma linha são
    // todos iguais. Em tabela, a largura das células varia e os vãos diferem.
    const justifiedLines = block.filter((l) => {
      if (l.segments.length < 3) return false;
      const gaps = l.segments.slice(1).map((seg, k) => seg.x0 - l.segments[k].x1);
      return Math.max(...gaps) - Math.min(...gaps) <= 1.5;
    }).length;
    if (justifiedLines > 0 && justifiedLines >= block.length / 2) continue;

    const rows: string[][] = [];
    let valid = true;
    for (const line of block) {
      const row = new Array<string>(columns.length).fill('');
      const used = new Set<number>();
      for (const seg of line.segments) {
        const col = columns.findIndex((c) => seg.x0 >= c.x0 - 0.5 && seg.x0 <= c.x1 + 0.5);
        if (col < 0) {
          valid = false;
          break;
        }
        row[col] = row[col] ? `${row[col]} ${seg.text}` : seg.text;
        used.add(col);
      }
      if (!valid || used.size < 2) {
        valid = false;
        break;
      }
      rows.push(row);
    }
    if (!valid) continue;

    // Células longas indicam texto corrido (ex.: duas colunas de página não detectadas), não tabela.
    const cells = rows.flat().filter(Boolean);
    const avgCellLength = cells.reduce((sum, c) => sum + c.length, 0) / cells.length;
    if (avgCellLength > 40) continue;

    return { rows, endIndex: stop };
  }
  return null;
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
      const table = detectTableAt(lines, i);
      if (table) {
        const tableRows = table.rows;
        i = table.endIndex;
        if (options.preserveTables) {
          blocks.push(formatGfmTable(tableRows));
        } else {
          blocks.push(tableRows.map((r) => `- ${r.filter(Boolean).join(' — ')}`).join('\n'));
        }
        continue;
      }

      // 3. Headings
      const headingPrefix = detectHeadingPrefix(curr, bodyFontSize);
      if (headingPrefix) {
        // Título quebrado em várias linhas (mesmo nível, linhas coladas) vira um título só.
        const headingParts = [curr.text];
        let prevHeading = curr;
        i += 1;
        while (i < lines.length) {
          const next = lines[i];
          const gap = prevHeading.y - next.y;
          if (
            detectHeadingPrefix(next, bodyFontSize) !== headingPrefix ||
            Math.abs(next.fontSize - prevHeading.fontSize) > 0.5 ||
            gap <= 0 ||
            gap > prevHeading.fontSize * 1.6
          ) {
            break;
          }
          headingParts.push(next.text);
          prevHeading = next;
          i += 1;
        }
        blocks.push(`${headingPrefix}${mergeParagraphLines(headingParts)}`);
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
        if (detectTableAt(lines, i)) break;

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
