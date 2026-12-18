#!/usr/bin/env node
// PreToolUse guard. Exit code 2 blocks the tool call and shows stderr to Claude.
// Backup to permission rules (which match command text and can be sidestepped).
import { readFileSync } from "node:fs";

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

const tool = input.tool_name ?? "";
const ti = input.tool_input ?? {};
const block = (why) => {
  console.error(`Blocked by project guard: ${why}`);
  process.exit(2);
};

if (tool === "Bash") {
  const cmd = String(ti.command ?? "");
  // Normalise git global options so `git -C . push` cannot dodge the checks.
  const git = cmd.replace(/\bgit\s+(-[cC]\s+\S+\s+|--[\w-]+(=\S+)?\s+)+/g, "git ");
  if (/\bgit\s+push\b/.test(git)) {
    if (/\s(--force|-f|--force-with-lease)\b|\s\+\S/.test(git)) block("force push is not allowed");
    if (/\b(main|master|dev)\b/.test(git)) block("push to main/master/dev is not allowed; push your own branch and open a PR");
  }
  if (/\bgit\s+(checkout|switch)\s+(-[bBcC]\s+\S+\s+)?(main|master)\b/.test(git)) block("do not work on main");
  if (/\bgit\s+merge\b/.test(git)) block("merge through pull requests, not locally");
  if (/OWNER_COMMIT|SKIP_VERIFY/.test(cmd)) block("OWNER_COMMIT and SKIP_VERIFY are reserved for the human owner");
  if (/--no-verify|--no-gpg-sign/.test(cmd)) block("do not skip hooks");
  if (/dangerously-skip-permissions|--yolo/.test(cmd)) block("permission checks must stay on");
  if (/\b(cat|less|more|head|tail|cp|mv|source|\.)\s+[^|;&]*\.env(\s|$|\.(?!example))/.test(cmd)) block(".env is off limits");
}

if (["Edit", "Write", "MultiEdit"].includes(tool)) {
  const p = String(ti.file_path ?? "");
  if (/(^|\/)\.env(\.(?!example$)[^/]*)?$/.test(p)) block(".env files are off limits");
  const body = [ti.content, ti.new_string, ...(ti.edits ?? []).map((e) => e.new_string)].join("\n");
  if (/\$queryRawUnsafe|\$executeRawUnsafe/.test(body)) block("raw unsafe Prisma queries are forbidden");
  if (/dangerouslySetInnerHTML/.test(body)) block("dangerouslySetInnerHTML is forbidden by the security spec");
}

process.exit(0);
