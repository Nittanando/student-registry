import { describe, expect, it } from "vitest";
import {
  STORED_NAME,
  assessmentStatus,
  checkUpload,
  detectFileKind,
  formatLateBy,
  isLateSubmission,
  maxFileBytes,
  parseDeadline,
  sanitizeFileName,
  toDeadlineInput,
} from "./domain";

const pdf = (extra = "") => new TextEncoder().encode(`%PDF-1.7\n${extra}%%EOF`);
const zip = (entries: string[]) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(entries.join("\0"))]);
const docx = () => zip(["[Content_Types].xml", "word/document.xml"]);

describe("detectFileKind", () => {
  it("recognises a PDF by its header", () => expect(detectFileKind(pdf())).toBe("pdf"));
  it("recognises a real DOCX (zip with [Content_Types].xml and word/)", () => expect(detectFileKind(docx())).toBe("docx"));

  it("rejects a plain ZIP, an XLSX and a PPTX even though they start with PK", () => {
    expect(detectFileKind(zip(["readme.txt"]))).toBeNull();
    expect(detectFileKind(zip(["[Content_Types].xml", "xl/workbook.xml"]))).toBeNull();
    expect(detectFileKind(zip(["[Content_Types].xml", "ppt/presentation.xml"]))).toBeNull();
  });

  it.each([
    ["an executable", Buffer.from("MZ\x90\x00")],
    ["a script", Buffer.from("#!/bin/sh\nrm -rf /")],
    ["HTML", Buffer.from("<html><script>alert(1)</script>")],
    ["a PDF header not at the start", Buffer.from("junk%PDF-1.7")],
    ["a truncated header", Buffer.from("%PD")],
    ["empty", Buffer.alloc(0)],
    ["a lowercase pdf header", Buffer.from("%pdf-1.7")],
  ])("rejects %s", (_n, bytes) => expect(detectFileKind(bytes)).toBeNull());

  it("honours a Uint8Array view with an offset", () => {
    const big = Buffer.concat([Buffer.from("xxxx"), Buffer.from(pdf())]);
    expect(detectFileKind(big.subarray(4))).toBe("pdf");
    expect(detectFileKind(big)).toBeNull();
  });
});

describe("checkUpload", () => {
  const max = 1024;
  it("accepts a valid PDF and DOCX", () => {
    expect(checkUpload({ name: "My Report.PDF", bytes: pdf() }, max)).toEqual({ ok: true, kind: "pdf", display_name: "My Report.pdf" });
    expect(checkUpload({ name: "essay.docx", bytes: docx() }, 100_000)).toMatchObject({ ok: true, kind: "docx" });
  });
  it("rejects empty, oversized, wrong content and mismatched extensions", () => {
    expect(checkUpload({ name: "a.pdf", bytes: new Uint8Array(0) }, max)).toEqual({ ok: false, reason: "empty" });
    expect(checkUpload({ name: "a.pdf", bytes: pdf("x".repeat(2000)) }, max)).toEqual({ ok: false, reason: "too_large" });
    expect(checkUpload({ name: "a.pdf", bytes: Buffer.from("MZ") }, max)).toEqual({ ok: false, reason: "bad_type" });
    expect(checkUpload({ name: "virus.exe", bytes: Buffer.from("MZ") }, max)).toEqual({ ok: false, reason: "bad_type" });
    expect(checkUpload({ name: "a.docx", bytes: pdf() }, max)).toEqual({ ok: false, reason: "extension_mismatch" });
    expect(checkUpload({ name: "a.pdf", bytes: docx() }, 100_000)).toEqual({ ok: false, reason: "extension_mismatch" });
    expect(checkUpload({ name: "noextension", bytes: pdf() }, max)).toEqual({ ok: false, reason: "extension_mismatch" });
  });
  it("allows a file of exactly the maximum size", () => {
    const exact = new Uint8Array(max);
    exact.set(pdf());
    expect(checkUpload({ name: "a.pdf", bytes: exact }, max).ok).toBe(true);
  });
});

describe("maxFileBytes", () => {
  it.each([
    ["10", 10 * 1048576],
    ["2", 2 * 1048576],
    [undefined, 10 * 1048576],
    ["abc", 10 * 1048576],
    ["0", 10 * 1048576],
    ["-5", 10 * 1048576],
    ["2.9", 2 * 1048576],
  ])("%j -> %d", (env, bytes) => expect(maxFileBytes(env)).toBe(bytes));
});

describe("sanitizeFileName", () => {
  it.each([
    ["../../etc/passwd.pdf", "passwd.pdf"],
    ["C:\\Users\\me\\thesis.pdf", "thesis.pdf"],
    ['evil"name<>.pdf', "evilname.pdf"],
    ["line\nbreak\r.pdf", "linebreak.pdf"],
    [".pdf", "submission.pdf"],
    ["", "submission.pdf"],
    ["..hidden.pdf", "hidden.pdf"],
    ["report.final.v2.pdf", "report.final.v2.pdf"],
  ])("%j -> %j", (raw, expected) => expect(sanitizeFileName(raw, "pdf")).toBe(expected));
  it("caps the length and keeps the extension", () => {
    const out = sanitizeFileName(`${"a".repeat(500)}.docx`, "docx");
    expect(out.length).toBe(105);
    expect(out.endsWith(".docx")).toBe(true);
  });
});

describe("STORED_NAME", () => {
  it("accepts only <uuid>.pdf|docx", () => {
    expect(STORED_NAME.test("3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.pdf")).toBe(true);
    expect(STORED_NAME.test("3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.docx")).toBe(true);
    for (const bad of ["../x.pdf", "a/b.pdf", "3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.exe", "3f2b8c1e-9d4a-4e7b-8c11-2a5f6d7e8f90.pdf/../x", "x.pdf", ""]) {
      expect(STORED_NAME.test(bad), bad).toBe(false);
    }
  });
});

describe("deadlines", () => {
  const deadline = new Date("2026-12-20T23:59:00Z");
  it("is late only strictly after the deadline", () => {
    expect(isLateSubmission(new Date("2026-12-20T23:59:00Z"), deadline)).toBe(false);
    expect(isLateSubmission(new Date("2026-12-20T23:59:00.001Z"), deadline)).toBe(true);
    expect(isLateSubmission(new Date("2026-12-01T00:00:00Z"), deadline)).toBe(false);
  });
  it("derives OPEN / PAST_DEADLINE", () => {
    expect(assessmentStatus(deadline, new Date("2026-12-20T23:59:00Z"))).toBe("OPEN");
    expect(assessmentStatus(deadline, new Date("2026-12-21T00:00:00Z"))).toBe("PAST_DEADLINE");
  });
  it.each([
    ["2026-12-21T09:15:00Z", "9h 16m"],
    ["2026-12-21T02:41:00Z", "2h 42m"],
    ["2026-12-21T00:11:00Z", "12m"],
    ["2026-12-24T04:00:00Z", "3d 4h"],
    ["2026-12-20T20:00:00Z", "0m"],
  ])("formatLateBy %s -> %s", (at, text) => expect(formatLateBy(new Date(at), deadline)).toBe(text));
  it("parses datetime-local as UTC and round-trips", () => {
    expect(parseDeadline("2026-12-20T23:59")?.toISOString()).toBe("2026-12-20T23:59:00.000Z");
    expect(toDeadlineInput(new Date("2026-12-20T23:59:00Z"))).toBe("2026-12-20T23:59");
    for (const bad of ["", "2026-12-20", "2026-13-01T10:00", "2026-02-30T10:00", "2026-12-20T24:00", "1999-01-01T00:00", "abc"]) {
      expect(parseDeadline(bad), bad).toBeNull();
    }
  });
});
