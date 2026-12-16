import { FILE_MIME } from "@/features/assessments/domain";
import { readUpload } from "@/features/assessments/storage";
import { prisma } from "@/shared/lib/prisma";
import { getCurrentUser } from "@/shared/lib/session";

// Authenticated file download. Files live outside public/ under random names, so this route is the
// only way to read one. Allowed: any STAFF user, or the STUDENT who owns the submission.
// Unknown, inactive, foreign and missing files all return the same 404 (no enumeration).

const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/api/submissions/[id]/download">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NOT_FOUND();

  const sub = await prisma.submission.findFirst({
    where: { id, is_active: true },
    select: { file_name: true, stored_path: true, student: { select: { user_id: true } } },
  });
  if (!sub) return NOT_FOUND();
  if (user.role === "STUDENT" && sub.student.user_id !== user.id) return NOT_FOUND();
  if (user.role !== "STAFF" && user.role !== "STUDENT") return NOT_FOUND();

  const bytes = await readUpload(sub.stored_path);
  if (!bytes) return NOT_FOUND();

  const kind = sub.stored_path.endsWith(".docx") ? "docx" : "pdf";
  const ascii = sub.file_name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": FILE_MIME[kind],
      "Content-Length": String(bytes.length),
      // attachment: the browser downloads, it never renders uploaded content on our origin.
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(sub.file_name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
