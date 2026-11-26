import type { PdfQueueItem } from '../utils/markdownHelpers';

export const DEMO_ITEMS: PdfQueueItem[] = [
  {
    id: 'demo-pdf-1',
    name: 'Especificacao_Arquitetura_2026.pdf',
    sizeBytes: 1843200,
    lastModified: Date.now() - 1000 * 60 * 60 * 24 * 2,
    status: 'converted',
    targetFileName: 'Especificacao_Arquitetura_2026.md',
    isDemo: true,
    markdownContent: `---
title: "Especificação de Arquitetura 2026"
source_pdf: "Especificacao_Arquitetura_2026.pdf"
---

# Especificação de Arquitetura 2026

Este documento resume os padrões de integração, pipelines de dados e requisitos de latência para os serviços internos no ciclo de 2026.

## 1. Visão Geral dos Componentes

| Serviço | Protocolo | Latência Alvo | Responsável |
| --- | --- | --- | --- |
| Gateway de Documentos | HTTPS / REST | 120 ms | Equipe Núcleo |
| Conversor Multimodal | gRPC / JSON | 850 ms | Equipe IA |
| Indexador Markdown | Async Queue | 400 ms | Equipe Busca |

## 2. Regras de Normalização

1. Todos os cabeçalhos devem manter hierarquia estrita sem saltos de nível.
2. Tabelas extraídas de relatórios financeiros utilizam formato GitHub Flavored Markdown.
3. Blocos técnicos preservam identificação explícita da linguagem:

\`\`\`typescript
export interface MarkdownExport {
  fileName: string;
  content: string;
}
\`\`\`

> Nota: Os arquivos convertidos podem ser editados no painel ao lado e exportados juntos em um único arquivo \`.zip\`.
`,
  },
  {
    id: 'demo-pdf-2',
    name: 'Contrato_Prestacao_Servicos_Q4.pdf',
    sizeBytes: 642500,
    lastModified: Date.now() - 1000 * 60 * 60 * 24 * 4,
    status: 'pending',
    targetFileName: 'Contrato_Prestacao_Servicos_Q4.md',
    isDemo: true,
  },
  {
    id: 'demo-pdf-3',
    name: 'Balanco_Consolidado_Trimestre_3.pdf',
    sizeBytes: 2490368,
    lastModified: Date.now() - 1000 * 60 * 60 * 24 * 6,
    status: 'pending',
    targetFileName: 'Balanco_Consolidado_Trimestre_3.md',
    isDemo: true,
  },
];

export function generateDemoMarkdownForFile(
  item: PdfQueueItem,
  includeFrontmatter: boolean
): string {
  const title = item.name.replace(/\.pdf$/i, '').replace(/_/g, ' ');
  const frontmatter = includeFrontmatter
    ? `---\ntitle: "${title}"\nsource_pdf: "${item.name}"\n---\n\n`
    : '';

  return `${frontmatter}# ${title}

Documento convertido a partir de **${item.name}**.

## Resumo Executivo

- Arquivo original: ${item.name}
- Formato final: Markdown estruturado (GFM)
- Estrutura preservada: Títulos, listas, citações e tabelas numéricas

## Dados Extraídos

| Seção | Descrição | Status |
| --- | --- | --- |
| Introdução | Contexto e escopo principal do documento | Extraído |
| Cláusulas / Itens | Regras operacionais e parâmetros técnicos | Extraído |
| Anexos | Referências complementares e datas-chave | Extraído |

> Conteúdo de demonstração pronto para visualização, edição e exportação em \`.zip\`.
`;
}
