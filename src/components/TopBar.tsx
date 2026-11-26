import React from 'react';
import { Archive, FilePlus2, Menu } from 'lucide-react';

export type ActiveNavSection = 'workspace' | 'converted' | 'guide';

interface TopBarProps {
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  convertedCount: number;
  isExportingZip: boolean;
  onDownloadZip: () => void;
  onTriggerAddFiles: () => void;
  onToggleMobileMenu?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  convertedCount,
  isExportingZip,
  onDownloadZip,
  onTriggerAddFiles,
  onToggleMobileMenu,
}) => {
  const hasConverted = convertedCount > 0;

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          {onToggleMobileMenu && (
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label="Abrir opções laterais"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectSection('workspace')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
          >
            FolioMark
          </button>
        </div>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => onSelectSection('workspace')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeSection === 'workspace'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Conversor
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('converted')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeSection === 'converted'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Convertidos
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('guide')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 ${
              activeSection === 'guide'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Como funciona
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {hasConverted ? (
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={isExportingZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Archive className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">
                {isExportingZip ? 'Gerando ZIP...' : `Baixar ZIP (${convertedCount})`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onTriggerAddFiles}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>Selecionar PDFs</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
