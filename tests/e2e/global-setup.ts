import { execSync } from "node:child_process";

/** Ensures the demo accounts exist before any spec runs (the seed is idempotent). */
export default function globalSetup() {
  execSync("npx prisma db seed", { stdio: "inherit" });
}
