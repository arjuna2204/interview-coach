import { describe, expect, it } from "vitest";
import { makePdf } from "../support/pdf";
import { extractResumeText, MAX_UPLOAD_BYTES, sniffKind, UploadError, validateResumeText } from "@/lib/ingest/extract";

const enc = (s: string) => new TextEncoder().encode(s);
const longText = "Analyst at Example Bank. Built a credit model used by 4 teams. ".repeat(10);

describe("upload validation", () => {
  it("sniffs type from bytes, not the name", () => {
    expect(sniffKind(enc("%PDF-1.7 ..."), "resume.txt")).toBe("pdf");
    expect(sniffKind(enc(longText), "resume.pdf")).toBe("text");
    expect(sniffKind(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]), "resume.docx")).toBe("docx");
    expect(() => sniffKind(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]), "resume.zip")).toThrow(UploadError);
    expect(() => sniffKind(new Uint8Array(200).fill(1), "x.bin")).toThrow(UploadError);
  });

  it("rejects files over 5 MB", async () => {
    await expect(extractResumeText(new Uint8Array(MAX_UPLOAD_BYTES + 1), "big.txt")).rejects.toMatchObject({ code: "too_large" });
  });

  it("extracts plain text and normalises whitespace", async () => {
    const { text, kind } = await extractResumeText(enc(`${longText}\r\n\r\n\r\n\r\nEnd   \n`), "r.txt");
    expect(kind).toBe("text");
    expect(text).not.toMatch(/\r|\n{3}/);
  });

  it("explains image-only / too-short text", () => {
    expect(() => validateResumeText("tiny")).toThrow(/scanned or image-only/);
  });

  it("extracts text from a real PDF and counts pages", async () => {
    const line = "Rotational Analyst at Example Bank. Rebuilt the credit exposure report in SQL for the risk team.";
    const { text, kind, pages } = await extractResumeText(makePdf([line, line, line]), "r.pdf");
    expect(kind).toBe("pdf");
    expect(pages).toBe(3);
    expect(text).toContain("Rebuilt the credit exposure report");
  });

  it("rejects PDFs over the page limit and image-only PDFs", async () => {
    await expect(extractResumeText(makePdf(Array(11).fill("page")), "r.pdf")).rejects.toMatchObject({ code: "too_many_pages" });
    await expect(extractResumeText(makePdf([""]), "r.pdf")).rejects.toMatchObject({ code: "no_text" });
  });

  it("reports unreadable PDFs cleanly", async () => {
    await expect(extractResumeText(enc("%PDF-1.7 garbage that is not a pdf"), "r.pdf")).rejects.toMatchObject({ code: "unreadable" });
  });
});
