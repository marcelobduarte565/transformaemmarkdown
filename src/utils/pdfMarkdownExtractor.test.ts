import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countMeaningfulTextChars,
  extractMarkdownFromPdfPages,
  type RawPdfPage,
} from './pdfMarkdownExtractor';

test('countMeaningfulTextChars distinguishes digital PDFs from image-only scans', () => {
  const scanned: RawPdfPage[] = [
    { pageNumber: 1, items: [{ str: '   ', x: 0, y: 0, width: 0, height: 12 }] },
  ];
  assert.equal(countMeaningfulTextChars(scanned), 0);

  const digital: RawPdfPage[] = [
    {
      pageNumber: 1,
      items: [
        { str: 'Dissertação de Mestrado em Educação', x: 72, y: 720, width: 200, height: 14 },
      ],
    },
  ];
  assert.ok(countMeaningfulTextChars(digital) >= 30);
});

test('extractMarkdownFromPdfPages formats headings, hyphenated paragraphs, lists, tables, and frontmatter', () => {
  const pages: RawPdfPage[] = [
    {
      pageNumber: 1,
      styles: {
        fBody: { fontFamily: 'serif' },
        fMono: { fontFamily: 'monospace' },
      },
      items: [
        { str: '1. Introdução', x: 72, y: 740, width: 120, height: 18, fontName: 'fBody' },
        { str: 'Este estudo analisa o desenvolvi-', x: 72, y: 710, width: 200, height: 11, fontName: 'fBody' },
        { str: 'mento educacional recente.', x: 72, y: 696, width: 150, height: 11, fontName: 'fBody' },
        { str: '• Primeiro objetivo', x: 72, y: 660, width: 120, height: 11, fontName: 'fBody' },
        { str: '• Segundo objetivo', x: 72, y: 646, width: 120, height: 11, fontName: 'fBody' },
        { str: 'Ano', x: 72, y: 610, width: 25, height: 11, fontName: 'fBody' },
        { str: 'Total', x: 180, y: 610, width: 35, height: 11, fontName: 'fBody' },
        { str: '2024', x: 72, y: 595, width: 30, height: 11, fontName: 'fBody' },
        { str: '140', x: 180, y: 595, width: 25, height: 11, fontName: 'fBody' },
        { str: 'const ok = true;', x: 72, y: 550, width: 110, height: 10, fontName: 'fMono' },
        { str: '1', x: 300, y: 40, width: 8, height: 10, fontName: 'fBody' },
      ],
    },
  ];

  const md = extractMarkdownFromPdfPages(pages, '2025_Rejane_DISSERT.pdf', {
    preserveTables: true,
    extractCodeAndMath: true,
    includeFrontmatter: true,
  });

  assert.match(md, /^---\ntitle: "2025 Rejane DISSERT"\nsource_pdf: "2025_Rejane_DISSERT\.pdf"\npages: 1\n---/);
  assert.match(md, /# 1\. Introdução/);
  assert.match(md, /analisa o desenvolvimento educacional recente\./);
  assert.match(md, /- Primeiro objetivo\n- Segundo objetivo/);
  assert.match(md, /\| Ano \| Total \|\n\| --- \| --- \|\n\| 2024 \| 140 \|/);
  assert.match(md, /```\nconst ok = true;\n```/);
  assert.doesNotMatch(md, /\n1\n$/);
});

test('extractMarkdownFromPdfPages falls back to lists when preserveTables is false', () => {
  const pages: RawPdfPage[] = [
    {
      pageNumber: 1,
      items: [
        { str: 'Item', x: 72, y: 700, width: 30, height: 11 },
        { str: 'Valor', x: 200, y: 700, width: 35, height: 11 },
        { str: 'A', x: 72, y: 685, width: 10, height: 11 },
        { str: '10', x: 200, y: 685, width: 15, height: 11 },
      ],
    },
  ];

  const md = extractMarkdownFromPdfPages(pages, 'tabela.pdf', {
    preserveTables: false,
    extractCodeAndMath: false,
    includeFrontmatter: false,
  });

  assert.match(md, /- Item — Valor\n- A — 10/);
  assert.doesNotMatch(md, /\| --- \|/);
});

test('extractMarkdownFromPdfPages ignores synthetic whitespace spacer items when detecting GFM tables', () => {
  const pages: RawPdfPage[] = [
    {
      pageNumber: 1,
      items: [
        { str: 'Turma', x: 72, y: 680, width: 31.8, height: 11 },
        { str: ' ', x: 103.8, y: 680, width: 88.2, height: 0 },
        { str: 'Participantes', x: 192, y: 680, width: 63.6, height: 11 },
        { str: 'Turma A', x: 72, y: 664, width: 42.2, height: 11 },
        { str: ' ', x: 114.2, y: 664, width: 77.8, height: 0 },
        { str: '32', x: 192, y: 664, width: 12.2, height: 11 },
      ],
    },
  ];

  const md = extractMarkdownFromPdfPages(pages, 'turmas.pdf', {
    preserveTables: true,
    extractCodeAndMath: true,
    includeFrontmatter: false,
  });

  assert.match(md, /\| Turma \| Participantes \|\n\| --- \| --- \|\n\| Turma A \| 32 \|/);
});


const opts = { preserveTables: true, extractCodeAndMath: true, includeFrontmatter: false };

test('two-column pages are read left column first, with full-width title on top and no fake tables', () => {
  const items: RawPdfPage['items'] = [
    { str: 'Paisagem urbana e ensino de Geografia', x: 72, y: 780, width: 450, height: 20 },
  ];
  for (let n = 0; n < 8; n += 1) {
    const y = 740 - n * 14;
    items.push({ str: `Esquerda linha ${n} com texto corrido do artigo`, x: 72, y, width: 210, height: 10 });
    items.push({ str: `Direita linha ${n} com texto corrido do artigo`, x: 310, y, width: 210, height: 10 });
  }

  const md = extractMarkdownFromPdfPages([{ pageNumber: 1, items }], 'artigo.pdf', opts);

  assert.match(md, /^# Paisagem urbana e ensino de Geografia/);
  assert.doesNotMatch(md, /\| --- \|/);
  const lastLeft = md.indexOf('Esquerda linha 7');
  const firstRight = md.indexOf('Direita linha 0');
  assert.ok(lastLeft > 0 && firstRight > lastLeft, 'coluna esquerda inteira antes da direita');
});

test('tables with close columns keep one value per cell and the same column count in every row', () => {
  const row = (y: number, a: string, b: string, c: string) => [
    { str: a, x: 72, y, width: a.length * 5, height: 10 },
    { str: b, x: 160, y, width: b.length * 5, height: 10 },
    { str: c, x: 222, y, width: c.length * 5, height: 10 },
  ];
  const items = [
    ...row(700, 'Bairro', 'População', 'Área (km²)'),
    ...row(686, 'Rubem Berta', '87.367', '8,6'),
    ...row(672, 'Restinga', '60.729', '38,6'),
    ...row(658, 'Centro Histórico', '39.154', '2,3'),
  ];

  const md = extractMarkdownFromPdfPages([{ pageNumber: 1, items }], 'bairros.pdf', opts);

  assert.match(
    md,
    /\| Bairro \| População \| Área \(km²\) \|\n\| --- \| --- \| --- \|\n\| Rubem Berta \| 87\.367 \| 8,6 \|\n\| Restinga \| 60\.729 \| 38,6 \|\n\| Centro Histórico \| 39\.154 \| 2,3 \|/
  );
});

test('stretched justified lines with evenly spaced words are not turned into tables', () => {
  const words = (y: number, list: string[]) =>
    list.map((w, k) => ({ str: w, x: 72 + k * 50, y, width: 40, height: 10 }));
  const items = [
    { str: 'A leitura da paisagem mostrou-se potente para', x: 72, y: 700, width: 240, height: 10 },
    ...words(686, ['articular', 'escala', 'local', 'global', 'exigiu']),
    ...words(672, ['mediação', 'docente', 'constante', 'para', 'evitar']),
    { str: 'descrições meramente visuais.', x: 72, y: 658, width: 150, height: 10 },
  ];

  const md = extractMarkdownFromPdfPages([{ pageNumber: 1, items }], 'texto.pdf', opts);

  assert.doesNotMatch(md, /\|/);
  assert.match(md, /potente para articular escala local global exigiu mediação/);
});
