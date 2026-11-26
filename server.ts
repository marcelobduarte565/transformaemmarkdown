import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  buildMarkdownFilename,
  computeMarkdownStats,
  formatPdfExtractionError,
  type ConversionOptions,
} from './src/utils/markdownHelpers.ts';
import {
  countMeaningfulTextChars,
  extractMarkdownFromPdfPages,
  type RawPdfPage,
  type RawPdfTextItem,
} from './src/utils/pdfMarkdownExtractor.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const UPLOAD_TEMP_DIR = path.join(os.tmpdir(), 'foliomark-uploads');
fs.mkdirSync(UPLOAD_TEMP_DIR, { recursive: true });

const CMAP_URL = pathToFileURL(
  path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps/') + path.sep
).href;
const STANDARD_FONT_DATA_URL = pathToFileURL(
  path.resolve(__dirname, 'node_modules/pdfjs-dist/standard_fonts/') + path.sep
).href;
const WASM_URL = pathToFileURL(
  path.resolve(__dirname, 'node_modules/pdfjs-dist/wasm/') + path.sep
).href;
const ICC_URL = pathToFileURL(
  path.resolve(__dirname, 'node_modules/pdfjs-dist/iccs/') + path.sep
).href;

interface PendingUploadSession {
  filePath: string;
  fileName: string;
  createdAt: number;
}

const uploadSessions = new Map<string, PendingUploadSession>();

// Clean stale temp upload files older than 30 minutes
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of uploadSessions.entries()) {
    if (session.createdAt < cutoff) {
      uploadSessions.delete(id);
      fs.promises.unlink(session.filePath).catch(() => undefined);
    }
  }
}, 5 * 60 * 1000).unref();

async function extractPdfPagesWithPdfJs(pdfBytes: Uint8Array): Promise<RawPdfPage[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true,
    stopAtErrors: false,
    cMapUrl: CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    wasmUrl: WASM_URL,
    iccUrl: ICC_URL,
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (err: unknown) {
    throw Object.assign(new Error(formatPdfExtractionError(err)), { statusCode: 422 });
  }

  try {
    const pages: RawPdfPage[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      try {
        const page = await doc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const items: RawPdfTextItem[] = [];

        for (const rawItem of textContent.items) {
          if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
          const t = rawItem.transform ?? [1, 0, 0, 1, 0, 0];
          const computedHeight =
            rawItem.height > 0
              ? rawItem.height
              : Math.hypot(t[2] ?? 0, t[3] ?? 0) || 12;

          items.push({
            str: rawItem.str,
            x: t[4] ?? 0,
            y: t[5] ?? 0,
            width: rawItem.width ?? 0,
            height: computedHeight,
            fontName: rawItem.fontName,
            hasEOL: rawItem.hasEOL,
          });
        }

        const styles: Record<string, { fontFamily?: string }> = {};
        if (textContent.styles) {
          for (const [key, val] of Object.entries(textContent.styles)) {
            styles[key] = { fontFamily: val?.fontFamily };
          }
        }

        pages.push({ pageNumber: pageNum, items, styles });
        page.cleanup();
      } catch {
        pages.push({ pageNumber: pageNum, items: [] });
      }
    }
    return pages;
  } finally {
    await doc.cleanup().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}

async function convertPdfBytesLocally(
  pdfBytes: Uint8Array,
  fileName: string,
  targetFileName: string | undefined,
  options: Partial<ConversionOptions> | undefined
) {
  const resolvedOptions: ConversionOptions = {
    preserveTables: options?.preserveTables ?? true,
    extractCodeAndMath: options?.extractCodeAndMath ?? true,
    includeFrontmatter: options?.includeFrontmatter ?? false,
  };

  const finalFileName = targetFileName?.trim()
    ? buildMarkdownFilename(targetFileName.replace(/\.md$/i, ''))
    : buildMarkdownFilename(fileName);

  const pages = await extractPdfPagesWithPdfJs(pdfBytes);
  if (countMeaningfulTextChars(pages) === 0) {
    throw Object.assign(
      new Error(
        'Este PDF contém apenas imagens digitalizadas (sem camada de texto selecionável). A conversão direta sem API precisa de texto selecionável.'
      ),
      { statusCode: 422 }
    );
  }

  const markdown = extractMarkdownFromPdfPages(pages, fileName, resolvedOptions);
  if (!markdown.trim()) {
    throw Object.assign(
      new Error('Não foi possível extrair texto legível deste arquivo PDF.'),
      { statusCode: 422 }
    );
  }

  return {
    markdown,
    targetFileName: finalFileName,
    stats: computeMarkdownStats(markdown),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));
  app.use(
    '/pdfjs',
    express.static(path.resolve(__dirname, 'node_modules/pdfjs-dist'), {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.mjs')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        }
      },
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Fast inline conversion for smaller PDFs (100% local, zero external APIs)
  app.post('/api/convert-upload', async (req: Request, res: Response) => {
    const { fileName, base64Pdf, targetFileName, options } = req.body as {
      fileName?: string;
      base64Pdf?: string;
      targetFileName?: string;
      options?: Partial<ConversionOptions>;
    };

    if (!fileName || !base64Pdf) {
      res.status(400).json({ error: 'Arquivo PDF e nome do arquivo são obrigatórios.' });
      return;
    }

    const cleanedBase64 = base64Pdf.replace(/^data:application\/pdf;base64,/, '').trim();
    if (!cleanedBase64) {
      res.status(400).json({ error: 'O arquivo PDF enviado está vazio.' });
      return;
    }

    try {
      const pdfBytes = Uint8Array.from(Buffer.from(cleanedBase64, 'base64'));
      const result = await convertPdfBytesLocally(
        pdfBytes,
        fileName,
        targetFileName,
        options
      );
      res.json(result);
    } catch (err: unknown) {
      const error = err as Error & { statusCode?: number };
      const statusCode = error.statusCode ?? 500;
      res.status(statusCode).json({
        error: error.message || 'Erro inesperado durante a conversão do PDF.',
      });
    }
  });

  // Chunked upload endpoints for large PDFs (no file size limit, zero external APIs)
  app.post('/api/upload/init', async (req: Request, res: Response) => {
    const { fileName } = req.body as { fileName?: string };
    if (!fileName) {
      res.status(400).json({ error: 'Nome do arquivo é obrigatório.' });
      return;
    }

    const uploadId = crypto.randomUUID();
    const filePath = path.join(UPLOAD_TEMP_DIR, `${uploadId}.pdf`);
    await fs.promises.writeFile(filePath, Buffer.alloc(0));
    uploadSessions.set(uploadId, {
      filePath,
      fileName,
      createdAt: Date.now(),
    });

    res.json({ uploadId });
  });

  app.post(
    '/api/upload/chunk',
    express.raw({ type: 'application/octet-stream', limit: '16mb' }),
    async (req: Request, res: Response) => {
      const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId : '';
      const session = uploadSessions.get(uploadId);
      if (!session) {
        res.status(404).json({ error: 'Sessão de envio não encontrada ou expirada.' });
        return;
      }

      const body = req.body;
      if (!Buffer.isBuffer(body)) {
        res.status(400).json({ error: 'Bloco binário inválido.' });
        return;
      }

      await fs.promises.appendFile(session.filePath, body);
      res.json({ ok: true, bytesReceived: body.length });
    }
  );

  app.post('/api/upload/complete', async (req: Request, res: Response) => {
    const { uploadId, targetFileName, options } = req.body as {
      uploadId?: string;
      targetFileName?: string;
      options?: Partial<ConversionOptions>;
    };

    const session = uploadId ? uploadSessions.get(uploadId) : undefined;
    if (!session) {
      res.status(404).json({ error: 'Sessão de envio não encontrada ou expirada.' });
      return;
    }

    uploadSessions.delete(uploadId!);

    try {
      const stat = await fs.promises.stat(session.filePath);
      if (stat.size === 0) {
        res.status(400).json({ error: 'O arquivo PDF enviado está vazio.' });
        return;
      }

      const fileBuffer = await fs.promises.readFile(session.filePath);
      const result = await convertPdfBytesLocally(
        new Uint8Array(fileBuffer),
        session.fileName,
        targetFileName,
        options
      );
      res.json(result);
    } catch (err: unknown) {
      const error = err as Error & { statusCode?: number };
      const statusCode = error.statusCode ?? 500;
      res.status(statusCode).json({
        error: error.message || 'Erro inesperado durante a conversão do PDF.',
      });
    } finally {
      fs.promises.unlink(session.filePath).catch(() => undefined);
    }
  });

  // Always return JSON errors for /api/* routes instead of HTML error pages
  app.use('/api', (err: Error, _req: Request, res: Response, _next: () => void) => {
    res.status(500).json({
      error: err?.message || 'Erro interno ao processar requisição.',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FolioMark server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
