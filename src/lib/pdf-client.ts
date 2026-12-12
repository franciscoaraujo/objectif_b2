"use client";

export type PdfExtractResult = {
  pages: string[];
  totalPages: number;
  usedOcr: boolean;
  ocrRange?: { start: number; end: number };
};

const DEFAULT_OCR_MAX_PAGES = 20;

/**
 * Extrai texto de um PDF no navegador.
 * 1) Tenta leitura vetorial rápida com `unpdf`.
 * 2) Se o PDF for apenas imagem (escaneado), renderiza as páginas em canvas e executa OCR em francês (`tesseract.js`).
 */
export async function extractPdfPagesInBrowser(
  file: File,
  options?: {
    pageStart?: number;
    pageEnd?: number;
    onProgress?: (status: string) => void;
  },
): Promise<PdfExtractResult> {
  const onProgress = options?.onProgress;
  onProgress?.("Lendo arquivo PDF…");

  const { extractText, getDocumentProxy } = await import("unpdf");
  const buffer = await file.arrayBuffer();

  // 1) Tentativa rápida (PDF com texto selecionável)
  try {
    const extracted = await extractText(new Uint8Array(buffer.slice(0)), { mergePages: false });
    const rawPages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text ?? "")];
    const totalChars = rawPages.join("").trim().length;
    if (totalChars >= 20) {
      return {
        pages: rawPages,
        totalPages: extracted.totalPages ?? rawPages.length,
        usedOcr: false,
      };
    }
  } catch {
    // Segue para tentativa com OCR via getDocumentProxy
  }

  // 2) Fallback com OCR em francês para PDFs escaneados (imagem)
  onProgress?.("PDF em imagem detectado. Iniciando OCR em francês…");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const totalPages = pdf.numPages;

  const startPage = Math.max(1, options?.pageStart ?? 1);
  const requestedEnd = options?.pageEnd ? Math.min(totalPages, options.pageEnd) : Math.min(totalPages, startPage + DEFAULT_OCR_MAX_PAGES - 1);
  const endPage = Math.max(startPage, requestedEnd);

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("fra");

  const pages: string[] = Array.from({ length: totalPages }, () => "");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    await worker.terminate();
    throw new Error("Não foi possível inicializar o canvas para OCR.");
  }

  try {
    for (let pageNum = startPage; pageNum <= endPage; pageNum += 1) {
      onProgress?.(`OCR em francês: página ${pageNum} de ${endPage} (total: ${totalPages})…`);
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas } as never).promise;
      const { data } = await worker.recognize(canvas);
      pages[pageNum - 1] = (data.text ?? "").trim();
    }
  } finally {
    await worker.terminate();
    canvas.width = 0;
    canvas.height = 0;
  }

  return {
    pages,
    totalPages,
    usedOcr: true,
    ocrRange: { start: startPage, end: endPage },
  };
}
