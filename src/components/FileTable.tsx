import React from 'react';
import {
  FileText,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  ArrowRight,
  Archive,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  type PdfQueueItem,
  type StatusFilter,
} from '../utils/markdownHelpers';

interface FileTableProps {
  items: PdfQueueItem[];
  totalCount: number;
  convertedCount: number;
  pendingCount: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (filter: StatusFilter) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  activeItemId: string | null;
  onOpenItem: (item: PdfQueueItem) => void;
  onConvertItem: (item: PdfQueueItem) => void;
  onRemoveItem: (id: string) => void;
  onConvertSelectedOrAll: () => void;
  onDownloadZip: () => void;
  zipFilename: string;
  onZipFilenameChange: (nextName: string) => void;
  isBatchConverting: boolean;
  isExportingZip: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
}

export const FileTable: React.FC<FileTableProps> = ({
  items,
  totalCount,
  convertedCount,
  pendingCount,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  activeItemId,
  onOpenItem,
  onConvertItem,
  onRemoveItem,
  onConvertSelectedOrAll,
  onDownloadZip,
  zipFilename,
  onZipFilenameChange,
  isBatchConverting,
  isExportingZip,
  errorMessage,
  onDismissError,
}) => {
  const allVisibleSelected =
    items.length > 0 && items.every((item) => selectedIds.has(item.id));
  const selectedCount = selectedIds.size;
  const hasInspectorOpen = Boolean(activeItemId);

  return (
    <section className="flex-1 min-w-0 w-full flex flex-col">
      {/* Contextual Header & Batch Actions */}
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-0.5">
              <span>Fila de Conversão</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {totalCount} {totalCount === 1 ? 'PDF' : 'PDFs'}
              </span>
              {convertedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-medium tabular-nums">
                    {convertedCount} {convertedCount === 1 ? 'convertido' : 'convertidos'}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-xl font-semibold text-slate-900 tracking-tight">
              Documentos PDF para Markdown
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(selectedCount > 0 || pendingCount > 0) && (
              <button
                type="button"
                onClick={onConvertSelectedOrAll}
                disabled={isBatchConverting}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isBatchConverting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Convertendo...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {selectedCount > 0
                        ? `Converter selecionados (${selectedCount})`
                        : `Converter todos (${pendingCount})`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            )}

            {convertedCount > 0 && (
              <button
                type="button"
                onClick={onDownloadZip}
                disabled={isExportingZip}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Archive className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="tabular-nums">
                  {isExportingZip
                    ? 'Gerando ZIP...'
                    : `Baixar .zip (${convertedCount})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Search + Segmented Status Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 sm:max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="pdf-queue-search" className="sr-only">
              Buscar arquivos PDF por nome
            </label>
            <input
              id="pdf-queue-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar PDF por nome..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filtrar por status"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto shrink-0"
          >
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'pending', label: 'Pendentes' },
                { id: 'converted', label: 'Convertidos' },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStatusFilterChange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Fechar aviso"
            className="p-1 text-red-700 hover:bg-red-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ZIP Filename Bar (visible when at least one file is ready) */}
      {convertedCount > 0 && (
        <div className="mb-3 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <label
            htmlFor="zip-filename-input"
            className="text-xs font-medium text-slate-600 flex items-center gap-2 shrink-0"
          >
            <Archive className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
            <span>Nome do pacote .zip</span>
          </label>
          <div className="flex items-center flex-1 sm:max-w-sm bg-slate-50 border border-slate-200 rounded-lg focus-within:border-blue-700 focus-within:ring-1 focus-within:ring-blue-700 focus-within:bg-white transition-colors">
            <input
              id="zip-filename-input"
              type="text"
              value={zipFilename}
              onChange={(e) => onZipFilenameChange(e.target.value)}
              placeholder="foliomark_markdowns"
              className="w-full min-w-0 bg-transparent px-3 py-1.5 font-mono text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <span className="pr-3 font-mono text-xs text-slate-400 select-none shrink-0">
              .zip
            </span>
          </div>
        </div>
      )}

      {/* High-Density Queue Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden w-full">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-3 sm:pl-4 pr-2 w-9">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={onToggleSelectAll}
                    aria-label="Selecionar todos os PDFs visíveis"
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2 sm:px-3">Arquivo PDF</th>
                <th
                  className={`py-2.5 px-3 text-right ${
                    hasInspectorOpen ? 'hidden 2xl:table-cell' : 'hidden sm:table-cell'
                  }`}
                >
                  Tamanho
                </th>
                <th className="py-2.5 px-2 sm:px-3 hidden sm:table-cell">Status</th>
                <th className="py-2.5 pl-2 pr-3 sm:pr-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-6 text-center">
                    <p className="text-sm font-medium text-slate-900">
                      Nenhum arquivo nesta visualização
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      {searchQuery
                        ? 'Tente ajustar a busca ou limpar o filtro de status.'
                        : 'Arraste arquivos PDF acima para iniciar a conversão em Markdown.'}
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isSelected = selectedIds.has(item.id);
                  const isActive = activeItemId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isActive ? 'bg-blue-50/50' : 'hover:bg-slate-50/90'
                      }`}
                    >
                      <td className="py-3 pl-3 sm:pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(item.id)}
                          aria-label={`Selecionar ${item.name}`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer"
                        />
                      </td>

                      <td className="py-3 px-2 sm:px-3 align-middle max-w-0 sm:max-w-none">
                        <button
                          type="button"
                          onClick={() => onOpenItem(item)}
                          className="group flex items-start gap-2 text-left w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
                        >
                          <FileText
                            className="w-4 h-4 text-slate-400 group-hover:text-blue-700 shrink-0 mt-0.5 transition-colors hidden sm:block"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`font-medium text-slate-900 group-hover:text-blue-700 truncate transition-colors ${
                                hasInspectorOpen
                                  ? 'max-w-[175px] sm:max-w-[260px] xl:max-w-[220px] 2xl:max-w-[300px]'
                                  : 'max-w-[175px] sm:max-w-[320px] lg:max-w-[400px]'
                              }`}
                            >
                              {item.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                              <span className="font-mono text-[11px] truncate max-w-[140px] sm:max-w-[210px]">
                                {item.targetFileName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums shrink-0">
                                {formatFileSize(item.sizeBytes)}
                              </span>
                              <span className="sm:hidden" aria-hidden="true">
                                ·
                              </span>
                              <span className="sm:hidden font-medium shrink-0 tabular-nums">
                                {item.status === 'converted'
                                  ? 'Pronto'
                                  : item.status === 'converting'
                                  ? item.progressLabel ||
                                    (typeof item.uploadProgress === 'number' &&
                                    item.uploadProgress < 100
                                      ? `${item.uploadProgress}%`
                                      : 'Convertendo')
                                  : item.status === 'error'
                                  ? 'Erro'
                                  : 'Pendente'}
                              </span>
                            </div>
                            {item.status === 'error' && item.errorMessage && (
                              <p className="text-xs text-red-700 mt-1 line-clamp-2 leading-snug">
                                {item.errorMessage}
                              </p>
                            )}
                          </div>
                        </button>
                      </td>

                      <td
                        className={`py-3 px-3 text-right text-xs text-slate-600 tabular-nums whitespace-nowrap ${
                          hasInspectorOpen ? 'hidden 2xl:table-cell' : 'hidden sm:table-cell'
                        }`}
                      >
                        {formatFileSize(item.sizeBytes)}
                      </td>

                      <td className="py-3 px-2 sm:px-3 align-middle whitespace-nowrap hidden sm:table-cell">
                        {item.status === 'converted' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Pronto no ZIP</span>
                          </span>
                        ) : item.status === 'converting' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 tabular-nums">
                            <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin shrink-0" />
                            <span>
                              {item.progressLabel
                                ? item.progressLabel
                                : typeof item.uploadProgress === 'number' &&
                                  item.uploadProgress < 100
                                ? `Enviando ${item.uploadProgress}%...`
                                : 'Convertendo...'}
                            </span>
                          </span>
                        ) : item.status === 'error' ? (
                          <span
                            title={item.errorMessage}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700"
                          >
                            <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            <span>Falhou</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Pendente</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 pl-2 pr-3 sm:pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {item.status === 'converted' ? (
                            <button
                              type="button"
                              onClick={() => onOpenItem(item)}
                              className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Abrir .md
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onConvertItem(item)}
                              disabled={item.status === 'converting'}
                              aria-label={`Converter ${item.name} para Markdown`}
                              className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer tabular-nums"
                            >
                              {item.status === 'converting'
                                ? typeof item.uploadProgress === 'number' &&
                                  item.uploadProgress > 0 &&
                                  item.uploadProgress < 100
                                  ? `${item.uploadProgress}%`
                                  : 'Processando...'
                                : item.status === 'error'
                                ? 'Tentar de novo'
                                : 'Converter'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            aria-label={`Remover ${item.name}`}
                            title="Remover da fila"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
