import type { Language } from "./schemas";

/** Reading engines for printed text. Mixed languages are written in Roman letters, so English covers them. */
const SCRIPTS: Partial<Record<Language, string>> = { hindi: "hin", bengali: "ben" };
const TIME_LIMIT = 90_000;

async function pdfWords(dataUrl: string): Promise<{ text: string; pictures: string[] }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, 5); n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : "")).join(""));
    }
    const text = pages.join("\n\n").trim();
    if (text.length > 20) return { text, pictures: [] };
  } finally {
    await task.destroy();
  }
  // A scanned sheet has no words inside it, only pictures of them.
  const { renderPdfPages } = await import("./pdf-pages");
  return { text: "", pictures: (await renderPdfPages(dataUrl)).pages.slice(0, 2) };
}

async function pictureWords(pictures: string[], language: Language | undefined): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const script = language && SCRIPTS[language];
  // The engine is downloaded once and kept by the browser. The picture itself never leaves the device.
  const worker = await createWorker(script ? ["eng", script] : "eng");
  try {
    const pages: string[] = [];
    for (const picture of pictures) pages.push((await worker.recognize(picture)).data.text);
    return pages.join("\n\n");
  } finally {
    await worker.terminate();
  }
}

/** Reads the printed words in a photo or PDF in the browser, for when the AI can't open pictures. Empty if there are none. */
export async function readAttachment(a: { image: string | null; pdf: string | null; language?: Language }): Promise<string> {
  const read = async () => {
    const sheet = a.pdf ? await pdfWords(a.pdf) : { text: "", pictures: [] };
    const pictures = [...sheet.pictures, ...(a.image ? [a.image] : [])];
    const seen = pictures.length ? await pictureWords(pictures, a.language) : "";
    return [sheet.text, seen].join("\n\n");
  };
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("took too long")), TIME_LIMIT));
  const words = (await Promise.race([read(), late])).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  // Fewer than a few letters or digits is noise, not a problem.
  return (words.match(/[\p{L}\p{N}]/gu) ?? []).length >= 4 ? words : "";
}
