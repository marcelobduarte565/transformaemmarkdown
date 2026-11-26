import React from 'react';
import { ArrowLeft, UploadCloud, FileCode2, Archive } from 'lucide-react';

interface GuideSectionProps {
  onBackToWorkspace: () => void;
}

export const GuideSection: React.FC<GuideSectionProps> = ({ onBackToWorkspace }) => {
  const steps = [
    {
      index: '01',
      icon: UploadCloud,
      title: 'Arraste um ou vários PDFs',
      description:
        'Solte seus documentos PDF diretamente na área de envio ou escolha os arquivos no computador. Você pode adicionar dezenas de PDFs na mesma fila.',
    },
    {
      index: '02',
      icon: FileCode2,
      title: 'Conversão para Markdown estruturado',
      description:
        'Cada PDF é convertido preservando títulos, listas, citações, blocos de código, fórmulas e tabelas no padrão GitHub Flavored Markdown (GFM), com editor ao vivo.',
    },
    {
      index: '03',
      icon: Archive,
      title: 'Download completo em arquivo .zip',
      description:
        'Quando os arquivos estiverem prontos, clique em Baixar ZIP para gerar um único pacote contendo todos os documentos .md convertidos e editados.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <button
        type="button"
        onClick={onBackToWorkspace}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Voltar para o Conversor</span>
      </button>

      <div className="mb-8">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-2">
          Como funciona o FolioMark
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
          Envie seus arquivos PDF diretamente no navegador, revise o Markdown gerado e baixe todos os resultados organizados em um único arquivo <span className="font-mono">.zip</span>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.index}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {step.index}
                  </span>
                  <Icon className="w-5 h-5 text-slate-400" aria-hidden="true" />
                </div>
                <h2 className="font-display text-base font-semibold text-slate-900 mb-2">
                  {step.title}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
