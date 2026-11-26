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

