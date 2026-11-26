import React, { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  Code2,
  FileText,
  Loader2,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  computeMarkdownStats,
  extractYamlFrontmatter,
  type PdfQueueItem,
} from '../utils/markdownHelpers';

interface MarkdownInspectorProps {
  item: PdfQueueItem | null;
  onClose: () => void;
  onUpdateMarkdown: (itemId: string, nextMarkdown: string) => void;
  onUpdateTargetName: (itemId: string, nextName: string) => void;
  onReconvert: (item: PdfQueueItem) => void;
}

export const MarkdownInspector: React.FC<MarkdownInspectorProps> = ({
  item,
  onClose,
  onUpdateMarkdown,
  onUpdateTargetName,
  onReconvert,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);

  if (!item) return null;

  const markdown = item.markdownContent ?? '';
  const stats = computeMarkdownStats(markdown);
  const { frontmatter, body: previewBody } = extractYamlFrontmatter(markdown);

  const handleCopy = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadSingle = () => {
    if (!markdown) return;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.targetFileName.toLowerCase().endsWith('.md')
      ? item.targetFileName
      : `${item.targetFileName}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      aria-label="Inspetor de Markdown"
      className="w-full xl:w-[440px] 2xl:w-[500px] shrink-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden xl:sticky xl:top-20 xl:max-h-[calc(100vh-6.5rem)]"
    >
      {/* Inspector Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/60">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <span className="truncate">Origem: {item.name}</span>
            {item.status === 'converted' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 font-medium shrink-0">
                  Incluído no ZIP
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="target-md-filename" className="sr-only">
              Nome do arquivo Markdown no ZIP
            </label>
            <input
              id="target-md-filename"
              type="text"
              value={item.targetFileName}
              onChange={(e) => onUpdateTargetName(item.id, e.target.value)}
              className="w-full font-mono text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel de visualização"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Converting / Pending / Error States inside Inspector */}
      {item.status === 'converting' ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center min-h-[340px]">
          <Loader2 className="w-7 h-7 text-blue-700 animate-spin mb-3" />
          <p className="text-sm font-medium text-slate-900 tabular-nums">
            {item.progressLabel
              ? `${item.progressLabel}${
                  typeof item.uploadProgress === 'number'
                    ? ` (${item.uploadProgress}%)`
                    : ''
                }`
              : 'Lendo PDF e gerando Markdown...'}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            Extraindo títulos, parágrafos, listas e tabelas de {item.name}.
          </p>
        </div>
      ) : item.status !== 'converted' && !markdown ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center min-h-[340px]">
          {item.status === 'error' ? (
            <div className="w-full max-w-xs bg-red-50 border border-red-200 rounded-xl p-4 mb-5 text-left">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-red-900 mb-1">
                    Não foi possível converter este PDF
                  </p>
                  <p className="text-xs text-red-800 leading-relaxed">
                    {item.errorMessage || 'Ocorreu um erro ao converter este PDF.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <FileText className="w-8 h-8 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-900">{item.name}</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs mb-5">
                Clique para converter este PDF para Markdown e adicioná-lo ao pacote .zip.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => onReconvert(item)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
          >
            <span>{item.status === 'error' ? 'Tentar novamente' : 'Converter agora'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* View Toggle & Unboxed Metrics */}
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Visualização</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Código</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
              <span>{stats.words} palavras</span>
              <span aria-hidden="true">·</span>
              <span>{stats.lines} linhas</span>
              <span aria-hidden="true">·</span>
              <span>{stats.headings} seções</span>
            </div>
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto min-h-[320px] max-h-[540px] p-4 bg-white">
            {viewMode === 'preview' ? (
              <div>
                {frontmatter && (
                  <dl className="mb-4 pb-3 border-b border-slate-200 grid grid-cols-1 gap-1 text-xs">
                    {frontmatter.map((entry) => (
                      <div key={entry.key} className="flex items-baseline gap-2">
                        <dt className="font-mono text-[11px] text-slate-400 shrink-0">
                          {entry.key}:
                        </dt>
                        <dd className="text-slate-700 font-medium truncate">
                          {entry.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="markdown-preview">
                  <Markdown remarkPlugins={[remarkGfm]}>{previewBody}</Markdown>
                </div>
              </div>
            ) : (
              <textarea
                aria-label="Editor de código Markdown"
                value={markdown}
                onChange={(e) => onUpdateMarkdown(item.id, e.target.value)}
                spellCheck={false}
                className="w-full h-[420px] font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 focus:outline-none focus:border-blue-700 resize-none"
              />
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onReconvert(item)}
                title="Reconverter PDF"
                aria-label="Reconverter PDF"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reconverter</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadSingle}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar .md</span>
            </button>
          </div>
        </>
      )}
    </aside>
  );
};
