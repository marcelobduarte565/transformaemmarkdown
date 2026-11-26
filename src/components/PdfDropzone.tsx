import React, { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

interface PdfDropzoneProps {
  compact?: boolean;
  onAddFiles: (files: FileList | File[]) => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const PdfDropzone: React.FC<PdfDropzoneProps> = ({
  compact = false,
  onAddFiles,
  fileInputRef,
}) => {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const inputRef = fileInputRef ?? internalRef;
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border-2 border-dashed rounded-xl transition-colors ${
        isDragging
          ? 'border-blue-700 bg-blue-50/70'
          : 'border-slate-300 bg-white hover:border-slate-400'
      } ${compact ? 'px-4 py-3.5' : 'px-6 py-10'}`}
    >
      <input
        ref={inputRef}
        id="pdf-upload-input"
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={handleChange}
        className="sr-only"
      />

      {compact ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
              <UploadCloud className="w-4 h-4 text-blue-700" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                Arraste mais arquivos PDF aqui
              </p>
              <p className="text-xs text-slate-500 truncate">
                Vários arquivos simultâneos · Sem limite de tamanho
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Adicionar PDFs
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center max-w-md mx-auto">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-3.5">
            <UploadCloud className="w-5 h-5 text-blue-700" aria-hidden="true" />
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Solte seus arquivos PDF aqui
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 mb-4 leading-relaxed">
            Envie um ou vários PDFs de uma vez, converta para Markdown estruturado e baixe tudo em um único arquivo <span className="font-mono text-slate-700">.zip</span>.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Escolher arquivos PDF
          </button>
        </div>
      )}
    </div>
  );
};
