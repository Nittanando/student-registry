export type ParamValue = string | number | boolean | null | undefined;

/**
 * Builds `pathname?query` from the current search params plus overrides.
 * An override of `undefined`, `null` or `""` removes that param, so list pages can
 * change one filter, drop the drawer, or reset to page 1 without losing the rest.
 */
export function buildHref(
  pathname: string,
  current: Record<string, string | undefined>,
  overrides: Record<string, ParamValue> = {},
): string {
  const merged: Record<string, ParamValue> = { ...current, ...overrides };
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value === undefined || value === null || value === "") continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Validates a user-supplied `return_to` so a server action can only redirect back to
 * the given path on this site (no open redirects). Returns the query params it
 * carries, or null if it is not a same-site link to `allowedPath`.
 */
export function parseReturnTo(
  returnTo: string,
  allowedPath: string,
): Record<string, string> | null {
  if (!returnTo.startsWith("/") || returnTo.startsWith("//") || returnTo.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(returnTo, "http://local.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://local.invalid" || url.pathname !== allowedPath) return null;
  const out: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}
