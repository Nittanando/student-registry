import "server-only";
import { prisma } from "@/shared/lib/prisma";

export interface ProgrammeOption {
  id: string;
  code: string;
  name: string;
  tuition_fee: string;
}

/** Active programmes for the registration form. `tuition_fee` is a plain string (Decimal is not serialisable). */
export async function listOpenProgrammes(): Promise<ProgrammeOption[]> {
  const rows = await prisma.programme.findMany({
    where: { is_active: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, tuition_fee: true },
  });
  return rows.map((r) => ({ ...r, tuition_fee: r.tuition_fee.toString() }));
}
