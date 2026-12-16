import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { STORED_NAME, type FileKind } from "./domain";

/** Upload directory: outside `public/`, never served directly. Override with UPLOAD_DIR. */
export function uploadDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR || "./uploads");
}

/**
 * Resolves a stored name to an absolute path, or null if it is not exactly `<uuid>.pdf|docx`
 * or would escape the upload directory. Every read, write and delete goes through this.
 */
export function resolveStored(storedName: string): string | null {
  if (!STORED_NAME.test(storedName)) return null;
  const dir = uploadDir();
  const full = path.join(/* turbopackIgnore: true */ dir, storedName);
  return full.startsWith(dir + path.sep) ? full : null;
}

/** Writes the bytes under a fresh random name (never derived from user input). Returns that name. */
export async function saveUpload(bytes: Uint8Array, kind: FileKind): Promise<string> {
  const name = `${randomUUID()}.${kind}`;
  const full = resolveStored(name)!;
  await mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
  await writeFile(full, bytes, { flag: "wx", mode: 0o600 }); // wx: never overwrite
  return name;
}

export async function readUpload(storedName: string): Promise<Buffer | null> {
  const full = resolveStored(storedName);
  if (!full) return null;
  try {
    return await readFile(/* turbopackIgnore: true */ full);
  } catch {
    return null;
  }
}

/** Best-effort removal; a missing file is not an error. */
export async function deleteUpload(storedName: string): Promise<void> {
  const full = resolveStored(storedName);
  if (!full) return;
  await unlink(full).catch(() => undefined);
}
