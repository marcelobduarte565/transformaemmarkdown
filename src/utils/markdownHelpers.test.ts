import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarkdownFilename,
  buildZipFilename,
  calculateUploadChunks,
  computeMarkdownStats,
  deduplicateZipEntries,
  extractYamlFrontmatter,
  filterPdfItems,
  formatFileSize,
  formatPdfExtractionError,
  safeParseJsonText,
  type PdfQueueItem,
} from './markdownHelpers';

test('extractYamlFrontmatter parses frontmatter keys and returns clean body', () => {
  const input = '---\ntitle: "Relatório 2026"\nsource_pdf: "rel.pdf"\n---\n\n# Título\nTexto';
  const parsed = extractYamlFrontmatter(input);
  assert.deepEqual(parsed.frontmatter, [
    { key: 'title', value: 'Relatório 2026' },
    { key: 'source_pdf', value: 'rel.pdf' },
  ]);
  assert.equal(parsed.body.trim(), '# Título\nTexto');

  const noFm = extractYamlFrontmatter('# Apenas Título');
  assert.equal(noFm.frontmatter, null);
  assert.equal(noFm.body, '# Apenas Título');
});

test('buildMarkdownFilename strips .pdf case-insensitively and sanitizes invalid chars', () => {
  assert.equal(buildMarkdownFilename('Relatorio_Q4.PDF'), 'Relatorio_Q4.md');
  assert.equal(buildMarkdownFilename('Contrato: 2026/01.pdf'), 'Contrato_ 2026_01.md');
  assert.equal(buildMarkdownFilename('Notas', '_md'), 'Notas_md.md');
  assert.equal(buildMarkdownFilename('   '), 'documento.md');
});

test('buildZipFilename normalizes .zip extension, sanitizes chars, and handles empty input', () => {
  assert.equal(buildZipFilename('dissertacoes_2025'), 'dissertacoes_2025.zip');
  assert.equal(buildZipFilename('dissertacoes_2025.ZIP'), 'dissertacoes_2025.zip');
  assert.equal(buildZipFilename('Pasta: 2026/11.zip.zip'), 'Pasta_ 2026_11.zip');
  assert.equal(buildZipFilename('   ', 'foliomark_markdowns_2026-11-26'), 'foliomark_markdowns_2026-11-26.zip');
});

test('formatFileSize formats bytes, KB, MB, and GB cleanly', () => {
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2,0 KB');
  assert.equal(formatFileSize(1572864), '1,5 MB');
  assert.equal(formatFileSize('1048576'), '1,0 MB');
});

test('computeMarkdownStats counts words, lines, headings, and GFM tables accurately', () => {
  const sample = [
    '# Título Principal',
    '',
    'Um parágrafo com cinco palavras.',
    '',
    '## Tabela de Dados',
    '',
    '| Coluna A | Coluna B |',
    '| --- | --- |',
    '| 10 | 20 |',
    '',
    '```ts',
    '# Comentário dentro de código não é título',
    'const x = 1;',
    '```',
  ].join('\n');

  const stats = computeMarkdownStats(sample);
  assert.equal(stats.headings, 2);
  assert.equal(stats.tables, 1);
  assert.equal(stats.lines, 14);
  assert.ok(stats.words >= 15);
});

test('filterPdfItems filters by query and conversion status', () => {
  const items: PdfQueueItem[] = [
    {
      id: '1',
      name: 'Contrato_Locacao.pdf',
      sizeBytes: 120000,
      lastModified: 1700000000000,
      status: 'pending',
      targetFileName: 'Contrato_Locacao.md',
    },
    {
      id: '2',
      name: 'Artigo_IA.pdf',
      sizeBytes: 340000,
      lastModified: 1700100000000,
      status: 'converted',
      targetFileName: 'Artigo_IA.md',
      markdownContent: '# Artigo',
    },
  ];

  assert.equal(filterPdfItems(items, '', 'all').length, 2);
  assert.equal(filterPdfItems(items, '', 'pending').length, 1);
  assert.equal(filterPdfItems(items, '', 'converted').length, 1);
  assert.equal(filterPdfItems(items, 'artigo', 'all').length, 1);
  assert.equal(filterPdfItems(items, 'contrato', 'converted').length, 0);
});

test('deduplicateZipEntries prevents filename collisions inside ZIP archive', () => {
  const entries = deduplicateZipEntries([
    { targetFileName: 'relatorio.md', markdownContent: '# A' },
    { targetFileName: 'Relatorio.md', markdownContent: '# B' },
    { targetFileName: 'notas', markdownContent: '# C' },
  ]);

  assert.deepEqual(
    entries.map((e) => e.zipPath),
    ['relatorio.md', 'Relatorio (2).md', 'notas.md']
  );
});

test('safeParseJsonText parses valid JSON and throws readable message on HTML', () => {
  const parsed = safeParseJsonText<{ ok: boolean }>('{"ok":true}', 200, 'Falha');
  assert.equal(parsed.ok, true);

  assert.throws(
    () => safeParseJsonText('<html><head><title>401</title></head></html>', 401, 'Falha'),
    /HTML inesperada \(HTTP 401\)/
  );
  assert.throws(() => safeParseJsonText('', 502, 'Falha'), /Falha \(HTTP 502\)/);
});

test('calculateUploadChunks splits large files into bounded sequential slices', () => {
  assert.deepEqual(calculateUploadChunks(0, 4), []);
  assert.deepEqual(calculateUploadChunks(10, 4), [
    { index: 0, start: 0, end: 4 },
    { index: 1, start: 4, end: 8 },
    { index: 2, start: 8, end: 10 },
  ]);
  const chunks45mb = calculateUploadChunks(45 * 1024 * 1024);
  assert.equal(chunks45mb.length, 12);
  assert.equal(chunks45mb[0].start, 0);
  assert.equal(chunks45mb[chunks45mb.length - 1].end, 45 * 1024 * 1024);
});

test('formatPdfExtractionError maps password, corrupt PDF, and generic errors to clear Portuguese', () => {
  const pwdErr = Object.assign(new Error('No password given'), { name: 'PasswordException' });
  assert.match(formatPdfExtractionError(pwdErr), /protegido por senha/i);

  const invalidErr = Object.assign(new Error('Invalid PDF structure.'), { name: 'InvalidPDFException' });
  assert.match(formatPdfExtractionError(invalidErr), /corrompido ou não é um PDF válido/i);

  assert.match(
    formatPdfExtractionError(new Error('Este PDF parece conter apenas imagens digitalizadas')),
    /imagens digitalizadas/i
  );
  assert.match(formatPdfExtractionError(null), /Não foi possível ler/i);
});


