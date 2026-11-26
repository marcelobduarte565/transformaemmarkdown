import React from 'react';
import { Trash2, X, Sparkles } from 'lucide-react';
import type { ConversionOptions } from '../utils/markdownHelpers';

interface OptionsSidebarProps {
  totalCount: number;
  convertedCount: number;
  pendingCount: number;
  options: ConversionOptions;
  onChangeOptions: (next: ConversionOptions) => void;
  onLoadDemo: () => void;
  onClearQueue: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const OptionsSidebar: React.FC<OptionsSidebarProps> = ({
  totalCount,
  convertedCount,
  pendingCount,
  options,
  onChangeOptions,
  onLoadDemo,
  onClearQueue,
  isOpenMobile,
  onCloseMobile,
}) => {
  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#F3F4F6] border-r border-slate-200 w-64 shrink-0">
      <div className="flex items-center justify-between px-4 pt-4 pb-2 lg:hidden">
        <span className="font-display text-sm font-semibold text-slate-900">
          Opções de Conversão
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu lateral"
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
        {/* Queue Summary */}
        <div>
          <h2 className="mb-3 text-xs font-semibold text-slate-500 tracking-wide">
            Resumo da Fila
          </h2>
          <dl className="space-y-2 text-sm bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="flex items-center justify-between">
              <dt className="text-slate-600 text-xs">Arquivos PDF</dt>
              <dd className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {totalCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600 text-xs">Prontos no ZIP</dt>
              <dd className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                {convertedCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-600 text-xs">Aguardando</dt>
              <dd className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {pendingCount}
              </dd>
            </div>
          </dl>
        </div>

        {/* Conversion Preferences */}
        <div className="pt-4 border-t border-slate-200">
          <h2 className="mb-3 text-xs font-semibold text-slate-500 tracking-wide">
            Opções de Conversão
          </h2>
          <div className="space-y-3.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.preserveTables}
                onChange={(e) =>
                  onChangeOptions({ ...options, preserveTables: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Preservar tabelas em formato Markdown (GFM)
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.extractCodeAndMath}
                onChange={(e) =>
                  onChangeOptions({ ...options, extractCodeAndMath: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Formatar blocos de código e fórmulas LaTeX
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.includeFrontmatter}
                onChange={(e) =>
                  onChangeOptions({ ...options, includeFrontmatter: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              <span className="text-xs text-slate-700 leading-snug">
                Incluir cabeçalho YAML (frontmatter)
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Footer Utilities */}
      <div className="p-3.5 border-t border-slate-200 bg-white/70 space-y-2">
        <button
          type="button"
          onClick={() => {
            onLoadDemo();
            onCloseMobile();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-blue-700" />
          <span>Carregar PDFs de exemplo</span>
        </button>

        {totalCount > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearQueue();
              onCloseMobile();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Limpar fila</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-[calc(100vh-4rem)] sticky top-16">
        {sidebarContent}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
