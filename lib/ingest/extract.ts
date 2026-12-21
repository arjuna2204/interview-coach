/**
 * Server-side text extraction for resume uploads (§12): type, size and page
 * checks, then PDF / DOCX / plain text to text.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;
export const MAX_RESUME_CHARS = 30_000;
const MIN_TEXT_CHARS = 200;

export class UploadError extends Error {
  constructor(
    message: string,
    readonly code: "too_large" | "bad_type" | "too_many_pages" | "no_text" | "too_long" | "unreadable",
  ) {
    super(message);
    this.name = "UploadError";
  }
}

type Kind = "pdf" | "docx" | "text";

/** Decide the type from magic bytes, not the client-supplied MIME type or name. */
export function sniffKind(bytes: Uint8Array, fileName: string): Kind {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "pdf";
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip && fileName.toLowerCase().endsWith(".docx")) return "docx";
  if (isZip) throw new UploadError("Only PDF, DOCX or plain-text resumes are supported.", "bad_type");
  // Plain text: must decode as UTF-8 without many control characters.
  const sample = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 4000));
  const controls = (sample.match(/[\u0000-\u0008\u000E-\u001F\uFFFD]/g) ?? []).length;
  if (controls > sample.length * 0.02) {
    throw new UploadError("Only PDF, DOCX or plain-text resumes are supported.", "bad_type");
  }
  return "text";
}

export async function extractResumeText(bytes: Uint8Array, fileName: string): Promise<{ text: string; kind: Kind; pages: number | null }> {
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new UploadError("Files must be 5 MB or smaller.", "too_large");
  const kind = sniffKind(bytes, fileName);

  let text: string;
  let pages: number | null = null;
  try {
    if (kind === "pdf") {
      const { getDocumentProxy, extractText } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      pages = pdf.numPages;
      if (pages > MAX_PDF_PAGES) {
        throw new UploadError(`Resumes must be ${MAX_PDF_PAGES} pages or fewer.`, "too_many_pages");
      }
      const out = await extractText(pdf, { mergePages: true });
      text = out.text;
    } else if (kind === "docx") {
      const mammoth = await import("mammoth");
      const out = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      text = out.value;
    } else {
      text = new TextDecoder("utf-8").decode(bytes);
    }
  } catch (err) {
    if (err instanceof UploadError) throw err;
    throw new UploadError("We couldn't read that file. Try another format or paste the text.", "unreadable");
  }

  return { text: validateResumeText(text), kind, pages };
}

/** Shared by uploads and pasted text. */
export function validateResumeText(raw: string): string {
  const text = raw.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < MIN_TEXT_CHARS) {
    throw new UploadError(
      "We couldn't find enough text. If this is a scanned or image-only PDF, paste the text instead.",
      "no_text",
    );
  }
  if (text.length > MAX_RESUME_CHARS) {
    throw new UploadError("That resume is too long. Keep it under about 10 pages of text.", "too_long");
  }
  return text;
}
