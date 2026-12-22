import { MAX_PDF_PAGES } from "./schemas";

const LONGEST_SIDE = 1400;

/** Draws a PDF's first pages as JPEG images, in the browser, for an AI that can't read PDFs. */
export async function renderPdfPages(dataUrl: string): Promise<{ pages: string[]; total: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONGEST_SIDE / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      pages.push(canvas.toDataURL("image/jpeg", 0.8));
    }
    return { pages, total: doc.numPages };
  } finally {
    await task.destroy();
  }
}
