import { redirect } from "next/navigation";
import { homePathFor } from "@/features/auth/domain";
import { getCurrentUser } from "@/shared/lib/session";

/** Anonymous -> /login, STAFF -> /staff, STUDENT -> /student. */
export default async function Home() {
  const user = await getCurrentUser();
  redirect(user ? homePathFor(user.role) : "/login");
}
