/** Pure, framework-free assessment and upload rules. */

export type FileKind = "pdf" | "docx";

export const FILE_EXTENSIONS: Record<FileKind, string> = { pdf: ".pdf", docx: ".docx" };
export const FILE_MIME: Record<FileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const PDF_MAGIC = Buffer.from("%PDF-");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK\x03\x04
const DOCX_MARKER = Buffer.from("[Content_Types].xml");
const DOCX_WORD_DIR = Buffer.from("word/");

/**
 * Detects the real file type from its bytes, never from the extension or the client's MIME type.
 *  - PDF: starts with `%PDF-`.
 *  - DOCX: a ZIP (`PK\x03\x04`) that also contains `[Content_Types].xml` and a `word/` entry,
 *    so a plain ZIP, XLSX or PPTX renamed to .docx is rejected.
 */
export function detectFileKind(bytes: Uint8Array): FileKind | null {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length >= PDF_MAGIC.length && buf.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) return "pdf";
  if (
    buf.length >= ZIP_MAGIC.length &&
    buf.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC) &&
    buf.includes(DOCX_MARKER) &&
    buf.includes(DOCX_WORD_DIR)
  ) {
    return "docx";
  }
  return null;
}

export type FileCheck =
  | { ok: true; kind: FileKind; display_name: string }
  | { ok: false; reason: "empty" | "too_large" | "bad_type" | "extension_mismatch" };

/** Maximum upload size in bytes, from MAX_FILE_SIZE_MB (default 10, never below 1 MB). */
export function maxFileBytes(env: string | undefined): number {
  const mb = Number(env);
  return (Number.isFinite(mb) && mb >= 1 ? Math.floor(mb) : 10) * 1024 * 1024;
}

/**
 * Display name for a client-supplied file name: base name only (no path), control characters and
 * path separators removed, length capped, extension preserved. It is only ever shown and used in
 * Content-Disposition; the file on disk is stored under a random UUID.
 */
export function sanitizeFileName(raw: string, kind: FileKind): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "").replace(/\s+/g, " ").trim();
  const ext = FILE_EXTENSIONS[kind];
  const stem = cleaned.replace(/\.[^.]*$/, "").replace(/^\.+/, "").trim().slice(0, 100);
  return `${stem || "submission"}${ext}`;
}

/** Full upload check: size, real content type, and that the extension agrees with the content. */
export function checkUpload(file: { name: string; bytes: Uint8Array }, maxBytes: number): FileCheck {
  if (file.bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (file.bytes.byteLength > maxBytes) return { ok: false, reason: "too_large" };
  const kind = detectFileKind(file.bytes);
  if (!kind) return { ok: false, reason: "bad_type" };
  if (!file.name.toLowerCase().endsWith(FILE_EXTENSIONS[kind])) return { ok: false, reason: "extension_mismatch" };
  return { ok: true, kind, display_name: sanitizeFileName(file.name, kind) };
}

export const UPLOAD_ERROR_MESSAGES: Record<Exclude<FileCheck, { ok: true }>["reason"], string> = {
  empty: "The file is empty.",
  too_large: "The file is too large.",
  bad_type: "Only PDF and DOCX files are accepted.",
  extension_mismatch: "The file extension does not match its content.",
};

/** A stored file name is always `<uuid>.pdf|docx`. Anything else is refused before touching disk. */
export const STORED_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx)$/;

// ───────────── Deadlines ─────────────

/** `is_late` is computed once, at submission time, and then frozen. A submission at the deadline is on time. */
export function isLateSubmission(submittedAt: Date, deadline: Date): boolean {
  return submittedAt.getTime() > deadline.getTime();
}

export type AssessmentStatus = "OPEN" | "PAST_DEADLINE";

export function assessmentStatus(deadline: Date, now: Date = new Date()): AssessmentStatus {
  return now.getTime() > deadline.getTime() ? "PAST_DEADLINE" : "OPEN";
}

/** "9h 16m", "2h 42m", "3d 4h", "12m": how long after the deadline a submission arrived. */
export function formatLateBy(submittedAt: Date, deadline: Date): string {
  const mins = Math.max(0, Math.floor((submittedAt.getTime() - deadline.getTime()) / 60_000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Parses an `<input type="datetime-local">` value ("2026-12-20T23:59") as UTC. */
export function parseDeadline(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi));
  const valid =
    date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60;
  return valid && y >= 2000 && y <= 2100 ? date : null;
}

/** The inverse, for pre-filling the edit form. */
export const toDeadlineInput = (d: Date) => d.toISOString().slice(0, 16);
