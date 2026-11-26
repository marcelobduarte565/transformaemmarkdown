import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { TopBar, type ActiveNavSection } from './components/TopBar';
import { OptionsSidebar } from './components/OptionsSidebar';
import { PdfDropzone } from './components/PdfDropzone';
import { FileTable } from './components/FileTable';
import { MarkdownInspector } from './components/MarkdownInspector';
import { GuideSection } from './components/GuideSection';
import {
  DEMO_ITEMS,
  generateDemoMarkdownForFile,
} from './data/demoWorkspace';
import {
  buildMarkdownFilename,
  buildZipFilename,
  calculateUploadChunks,
  deduplicateZipEntries,
  filterPdfItems,
  safeParseJsonText,
  type ConversionOptions,
  type PdfQueueItem,
  type StatusFilter,
} from './utils/markdownHelpers';
import {
  convertPdfInBrowser,
  PdfWorkerLoadError,
} from './utils/browserPdfConverter';

const INLINE_CONVERT_THRESHOLD_BYTES = 14 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Não foi possível ler o arquivo ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeSection, setActiveSection] = useState<ActiveNavSection>('workspace');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [items, setItems] = useState<PdfQueueItem[]>(() => {
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1'
    ) {
      return DEMO_ITEMS;
    }
    return [];
  });

  const [activeItemId, setActiveItemId] = useState<string | null>(() => {
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1'
    ) {
      return DEMO_ITEMS[0].id;
    }
    return null;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [queueError, setQueueError] = useState<string | null>(null);

  const [isBatchConverting, setIsBatchConverting] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [zipFilename, setZipFilename] = useState(
    () => `foliomark_markdowns_${new Date().toISOString().slice(0, 10)}`
  );

  const [options, setOptions] = useState<ConversionOptions>({
    preserveTables: true,
    extractCodeAndMath: true,
    includeFrontmatter: false,
  });

  useEffect(() => {
    if (activeItemId && !items.some((item) => item.id === activeItemId)) {
      setActiveItemId(null);
    }
  }, [activeItemId, items]);

  const handleAddFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const validItems: PdfQueueItem[] = [];
    const rejectedNames: string[] = [];

    for (const file of incoming) {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        rejectedNames.push(file.name);
        continue;
      }

      validItems.push({
        id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        sizeBytes: file.size,
        lastModified: file.lastModified,
        file,
        status: 'pending',
        targetFileName: buildMarkdownFilename(file.name),
      });
    }

    if (rejectedNames.length > 0) {
      setQueueError(
        `Apenas arquivos .pdf são aceitos (${rejectedNames.join(', ')}).`
      );
    } else {
      setQueueError(null);
    }

    if (validItems.length > 0) {
      setItems((prev) => [...prev, ...validItems]);
      setActiveSection('workspace');
    }
  }, []);

  const convertItem = useCallback(
    async (item: PdfQueueItem) => {
      setActiveItemId(item.id);
      setItems((prev) =>
        prev.map((curr) =>
          curr.id === item.id
            ? {
                ...curr,
                status: 'converting',
                uploadProgress: !item.isDemo && item.file ? 0 : undefined,
                progressLabel: !item.isDemo && item.file ? 'Lendo PDF...' : undefined,
                errorMessage: undefined,
              }
            : curr
        )
      );

      if (item.isDemo || !item.file) {
        await new Promise((r) => setTimeout(r, 400));
        const markdown = generateDemoMarkdownForFile(item, options.includeFrontmatter);
        setItems((prev) =>
          prev.map((curr) =>
            curr.id === item.id
              ? {
                  ...curr,
                  status: 'converted',
                  uploadProgress: undefined,
                  progressLabel: undefined,
                  markdownContent: markdown,
                }
              : curr
          )
        );
        return;
      }

      try {
        let data: {
          markdown?: string;
          targetFileName?: string;
          error?: string;
        };

        try {
          data = await convertPdfInBrowser(
            item.file,
            item.targetFileName,
            options,
            (percent, label) => {
              setItems((prev) =>
                prev.map((curr) =>
                  curr.id === item.id
                    ? { ...curr, uploadProgress: percent, progressLabel: label }
                    : curr
                )
              );
            }
          );
        } catch (browserErr: unknown) {
          if (!(browserErr instanceof PdfWorkerLoadError)) {
            throw browserErr;
          }

          if (item.file.size <= INLINE_CONVERT_THRESHOLD_BYTES) {
            const base64Pdf = await readFileAsBase64(item.file);
            const res = await fetch('/api/convert-upload', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fileName: item.name,
                base64Pdf,
                targetFileName: item.targetFileName,
                options,
              }),
            });

            const rawText = await res.text();
            data = safeParseJsonText<{
              markdown?: string;
              targetFileName?: string;
              error?: string;
            }>(rawText, res.status, 'Erro ao converter o PDF');

            if (!res.ok) {
              throw new Error(data.error || 'Erro ao converter o PDF.');
            }
          } else {
            const initRes = await fetch('/api/upload/init', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName: item.name }),
            });
            const initRaw = await initRes.text();
            const initData = safeParseJsonText<{ uploadId?: string; error?: string }>(
              initRaw,
              initRes.status,
              'Erro ao iniciar o envio do PDF'
            );
            if (!initRes.ok || !initData.uploadId) {
              throw new Error(initData.error || 'Erro ao iniciar o envio do PDF.');
            }

            const chunks = calculateUploadChunks(item.file.size);
            for (const chunk of chunks) {
              const slice = item.file.slice(chunk.start, chunk.end);
              const chunkRes = await fetch(
                `/api/upload/chunk?uploadId=${encodeURIComponent(initData.uploadId)}&index=${chunk.index}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/octet-stream' },
                  body: slice,
                }
              );
              const chunkRaw = await chunkRes.text();
              const chunkData = safeParseJsonText<{ ok?: boolean; error?: string }>(
                chunkRaw,
                chunkRes.status,
                'Erro ao enviar bloco do PDF'
              );
              if (!chunkRes.ok) {
                throw new Error(chunkData.error || 'Erro ao enviar bloco do PDF.');
              }

              const progress = Math.round(((chunk.index + 1) / chunks.length) * 100);
              setItems((prev) =>
                prev.map((curr) =>
                  curr.id === item.id
                    ? {
                        ...curr,
                        uploadProgress: progress,
                        progressLabel: `Enviando ${progress}%`,
                      }
                    : curr
                )
              );
            }

            const completeRes = await fetch('/api/upload/complete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                uploadId: initData.uploadId,
                targetFileName: item.targetFileName,
                options,
              }),
            });
            const completeRaw = await completeRes.text();
            data = safeParseJsonText<{
              markdown?: string;
              targetFileName?: string;
              error?: string;
            }>(completeRaw, completeRes.status, 'Erro ao converter o PDF');

            if (!completeRes.ok) {
              throw new Error(data.error || 'Erro ao converter o PDF.');
            }
          }
        }

        setItems((prev) =>
          prev.map((curr) =>
            curr.id === item.id
              ? {
                  ...curr,
                  status: 'converted',
                  uploadProgress: undefined,
                  progressLabel: undefined,
                  markdownContent: data.markdown ?? '',
                  targetFileName: data.targetFileName ?? curr.targetFileName,
                }
              : curr
          )
        );
      } catch (err: unknown) {
        const error = err as Error;
        setItems((prev) =>
          prev.map((curr) =>
            curr.id === item.id
              ? {
                  ...curr,
                  status: 'error',
                  uploadProgress: undefined,
                  progressLabel: undefined,
                  errorMessage: error.message || 'Falha na conversão.',
                }
              : curr
          )
        );
      }
    },
    [options]
  );

  const handleConvertSelectedOrAll = async () => {
    const targets =
      selectedIds.size > 0
        ? items.filter((item) => selectedIds.has(item.id))
        : items.filter((item) => item.status === 'pending' || item.status === 'error');

    if (targets.length === 0) return;

    setIsBatchConverting(true);
    try {
      for (const target of targets) {
        await convertItem(target);
      }
      setSelectedIds(new Set());
    } finally {
      setIsBatchConverting(false);
    }
  };

  const handleDownloadZip = async () => {
    const convertedItems = items.filter(
      (item) => item.status === 'converted' && typeof item.markdownContent === 'string'
    );
    if (convertedItems.length === 0) return;

    setIsExportingZip(true);
    setQueueError(null);
    try {
      const zip = new JSZip();
      const entries = deduplicateZipEntries(
        convertedItems.map((item) => ({
          targetFileName: item.targetFileName,
          markdownContent: item.markdownContent ?? '',
        }))
      );

      for (const entry of entries) {
        zip.file(entry.zipPath, entry.content);
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildZipFilename(
        zipFilename,
        `foliomark_markdowns_${new Date().toISOString().slice(0, 10)}`
      );
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const error = err as Error;
      setQueueError(error.message || 'Não foi possível gerar o arquivo ZIP.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const convertedCount = useMemo(
    () => items.filter((i) => i.status === 'converted').length,
    [items]
  );

  const pendingCount = useMemo(
    () => items.filter((i) => i.status === 'pending' || i.status === 'error').length,
    [items]
  );

  const scopedItems = useMemo(() => {
    if (activeSection === 'converted') {
      return items.filter((i) => i.status === 'converted');
    }
    return items;
  }, [activeSection, items]);

  const effectiveStatusFilter: StatusFilter =
    activeSection === 'converted' ? 'converted' : statusFilter;

  const visibleItems = useMemo(
    () => filterPdfItems(scopedItems, searchQuery, effectiveStatusFilter),
    [scopedItems, searchQuery, effectiveStatusFilter]
  );

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeItemId) ?? null,
    [items, activeItemId]
  );

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    const allSelected =
      visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (activeItemId === id) {
      setActiveItemId(null);
    }
  };

  const handleLoadDemo = () => {
    setItems(DEMO_ITEMS);
    setActiveItemId(DEMO_ITEMS[0].id);
    setSelectedIds(new Set());
    setQueueError(null);
    setActiveSection('workspace');
  };

  const handleClearQueue = () => {
    setItems([]);
    setSelectedIds(new Set());
    setActiveItemId(null);
    setQueueError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] text-slate-900 overflow-x-hidden">
      <TopBar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec === 'converted') setStatusFilter('converted');
          else if (sec === 'workspace' && statusFilter === 'converted') {
            setStatusFilter('all');
          }
        }}
        convertedCount={convertedCount}
        isExportingZip={isExportingZip}
        onDownloadZip={() => void handleDownloadZip()}
        onTriggerAddFiles={() => {
          setActiveSection('workspace');
          fileInputRef.current?.click();
        }}
        onToggleMobileMenu={() => setIsMobileSidebarOpen((v) => !v)}
      />

      {activeSection === 'guide' ? (
        <GuideSection onBackToWorkspace={() => setActiveSection('workspace')} />
      ) : (
        <div className="flex-1 flex max-w-[1600px] w-full mx-auto">
          <OptionsSidebar
            totalCount={items.length}
            convertedCount={convertedCount}
            pendingCount={pendingCount}
            options={options}
            onChangeOptions={setOptions}
            onLoadDemo={handleLoadDemo}
            onClearQueue={handleClearQueue}
            isOpenMobile={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
          />

          <main className="flex-1 min-w-0 p-4 sm:p-6 flex flex-col gap-6">
            <PdfDropzone
              compact={items.length > 0}
              onAddFiles={handleAddFiles}
              fileInputRef={fileInputRef}
            />

            {items.length > 0 && (
              <div className="flex flex-col xl:flex-row gap-6 items-start">
                <FileTable
                  items={visibleItems}
                  totalCount={scopedItems.length}
                  convertedCount={convertedCount}
                  pendingCount={pendingCount}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  statusFilter={effectiveStatusFilter}
                  onStatusFilterChange={(f) => {
                    setStatusFilter(f);
                    if (activeSection === 'converted' && f !== 'converted') {
                      setActiveSection('workspace');
                    }
                  }}
                  selectedIds={selectedIds}
                  onToggleSelect={handleToggleSelect}
                  onToggleSelectAll={handleToggleSelectAll}
                  activeItemId={activeItemId}
                  onOpenItem={(item) => setActiveItemId(item.id)}
                  onConvertItem={(item) => void convertItem(item)}
                  onRemoveItem={handleRemoveItem}
                  onConvertSelectedOrAll={() => void handleConvertSelectedOrAll()}
                  onDownloadZip={() => void handleDownloadZip()}
                  zipFilename={zipFilename}
                  onZipFilenameChange={setZipFilename}
                  isBatchConverting={isBatchConverting}
                  isExportingZip={isExportingZip}
                  errorMessage={queueError}
                  onDismissError={() => setQueueError(null)}
                />

                <MarkdownInspector
                  item={activeItem}
                  onClose={() => setActiveItemId(null)}
                  onUpdateMarkdown={(itemId, nextMd) => {
                    setItems((prev) =>
                      prev.map((i) =>
                        i.id === itemId ? { ...i, markdownContent: nextMd } : i
                      )
                    );
                  }}
                  onUpdateTargetName={(itemId, nextName) => {
                    setItems((prev) =>
                      prev.map((i) =>
                        i.id === itemId ? { ...i, targetFileName: nextName } : i
                      )
                    );
                  }}
                  onReconvert={(item) => void convertItem(item)}
                />
              </div>
            )}
          </main>
        </div>
      )}
    </div>
  );
}
