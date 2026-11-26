export type ConversionStatus = 'pending' | 'converting' | 'converted' | 'error';

export type StatusFilter = 'all' | 'pending' | 'converted';

export interface ConversionOptions {
  preserveTables: boolean;
  extractCodeAndMath: boolean;
  includeFrontmatter: boolean;
}

export interface PdfQueueItem {
  id: string;
  name: string;
  sizeBytes: number;
  lastModified: number;
  file?: File;
  status: ConversionStatus;
  uploadProgress?: number;
  progressLabel?: string;
  markdownContent?: string;
  targetFileName: string;
  errorMessage?: string;
  isDemo?: boolean;
}

export interface MarkdownStats {
  words: number;
  lines: number;
  headings: number;
  tables: number;
  characters: number;
}

export function buildMarkdownFilename(pdfName: string, customSuffix = ''): string {
  const trimmed = pdfName.trim() || 'documento';
  const withoutExt = trimmed.replace(/\.pdf$/i, '');
  const sanitized = withoutExt.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'documento';
  const suffix = customSuffix.trim();
  return `${sanitized}${suffix}.md`;
}

export function buildZipFilename(rawName: string, fallbackBase = 'foliomark_markdowns'): string {
  const withoutExt = rawName.trim().replace(/(?:\.zip)+$/i, '');
  const sanitized =
    withoutExt.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() ||
    fallbackBase.replace(/(?:\.zip)+$/i, '').trim() ||
    'foliomark_markdowns';
  return `${sanitized}.zip`;
}

export function formatFileSize(bytesInput: number | string | undefined | null): string {
  const bytes = typeof bytesInput === 'string' ? Number(bytesInput) : Number(bytesInput ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(kb >= 100 ? 0 : 1).replace('.', ',')} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1).replace('.', ',')} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2).replace('.', ',')} GB`;
}

export function computeMarkdownStats(markdown: string): MarkdownStats {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  if (!trimmed) {
    return { words: 0, lines: 0, headings: 0, tables: 0, characters: 0 };
  }

  const linesArr = normalized.split('\n');
  const words = trimmed
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  let headings = 0;
  let tables = 0;
  let inCodeBlock = false;
  let inTable = false;

  for (const rawLine of linesArr) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      inTable = false;
      continue;
    }
    if (inCodeBlock) continue;

    if (/^#{1,6}\s+\S/.test(line)) {
      headings += 1;
    }

    if (/^\|.+\|$/.test(line) && /^\|[\s:-]+\|/.test(line)) {
      if (!inTable) {
        tables += 1;
        inTable = true;
      }
    } else if (!line.startsWith('|')) {
      inTable = false;
    }
  }

  return {
    words,
    lines: linesArr.length,
    headings,
    tables,
    characters: normalized.length,
  };
}

export function extractYamlFrontmatter(markdown: string): {
  frontmatter: Array<{ key: string; value: string }> | null;
  body: string;
} {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { frontmatter: null, body: markdown };
  }

  const rawBlock = match[1];
  const body = match[2] ?? '';
  const entries: Array<{ key: string; value: string }> = [];

  for (const line of rawBlock.split('\n')) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
    if (kv) {
      const cleanValue = kv[2].trim().replace(/^["']|["']$/g, '');
      entries.push({ key: kv[1].trim(), value: cleanValue });
    }
  }

  if (entries.length === 0) {
    return { frontmatter: null, body: markdown };
  }

  return { frontmatter: entries, body };
}

export function filterPdfItems(
  items: PdfQueueItem[],
  query: string,
  statusFilter: StatusFilter
): PdfQueueItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    const matchesQuery =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.targetFileName.toLowerCase().includes(q);

    if (!matchesQuery) return false;

    if (statusFilter === 'pending') {
      return item.status === 'pending' || item.status === 'error';
    }
    if (statusFilter === 'converted') {
      return item.status === 'converted';
    }
    return true;
  });
}

export function deduplicateZipEntries(
  items: Array<{ targetFileName: string; markdownContent: string }>
): Array<{ zipPath: string; content: string }> {
  const usedNames = new Map<string, number>();
  return items.map((item) => {
    const rawName = item.targetFileName.trim() || 'documento.md';
    const ensuredMd = rawName.toLowerCase().endsWith('.md') ? rawName : `${rawName}.md`;
    const sanitized = ensuredMd.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    const lower = sanitized.toLowerCase();

    const count = usedNames.get(lower) ?? 0;
    usedNames.set(lower, count + 1);

    if (count === 0) {
      return { zipPath: sanitized, content: item.markdownContent };
    }

    const base = sanitized.replace(/\.md$/i, '');
    return {
      zipPath: `${base} (${count + 1}).md`,
      content: item.markdownContent,
    };
  });
}

export function safeParseJsonText<T>(
  rawText: string,
  status: number,
  fallbackMessage: string
): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`${fallbackMessage} (HTTP ${status})`);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (trimmed.startsWith('<')) {
      throw new Error(
        `O servidor retornou uma resposta HTML inesperada (HTTP ${status}). Tente novamente.`
      );
    }
    throw new Error(`${fallbackMessage} (HTTP ${status})`);
  }
}

export function calculateUploadChunks(
  totalBytes: number,
  chunkSizeBytes = 4 * 1024 * 1024
): Array<{ index: number; start: number; end: number }> {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return [];
  }
  const safeChunkSize = Math.max(1, Math.floor(chunkSizeBytes));
  const chunks: Array<{ index: number; start: number; end: number }> = [];
  let index = 0;
  for (let start = 0; start < totalBytes; start += safeChunkSize) {
    chunks.push({
      index,
      start,
      end: Math.min(start + safeChunkSize, totalBytes),
    });
    index += 1;
  }
  return chunks;
}

export function formatPdfExtractionError(err: unknown): string {
  const errObj = (err ?? {}) as { name?: string; message?: string };
  const name = typeof errObj.name === 'string' ? errObj.name : '';
  const msg = typeof errObj.message === 'string' ? errObj.message.trim() : '';
  const combined = `${name} ${msg}`;

  if (/PasswordException|password/i.test(combined)) {
    return 'Este PDF está protegido por senha. Remova a senha do arquivo antes de converter.';
  }

  if (
    /InvalidPDFException|MissingPDFException|invalid pdf|badly formed|stream must have data|no pdf header/i.test(
      combined
    )
  ) {
    return 'O arquivo está corrompido ou não é um PDF válido.';
  }

  if (/AbortError|aborted/i.test(combined)) {
    return 'A conversão foi cancelada.';
  }

  if (/UnexpectedResponseException|HTTP \d{3}|failed to fetch|network/i.test(combined)) {
    return 'Falha de rede ao ler ou enviar o arquivo PDF. Tente novamente.';
  }

  return msg || 'Não foi possível ler o conteúdo deste arquivo PDF.';
}


