import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Content-Security-Policy. 'unsafe-inline' is needed for Next's inline bootstrap
// scripts and Tailwind/next-font styles; 'unsafe-eval' is dev-only (React refresh).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

// Server Actions cap the request body at 1 MB by default, which would reject every upload under
// MAX_FILE_SIZE_MB (default 10). Allow the largest permitted file plus 1 MB of multipart overhead.
// Keep the parsing in step with maxFileBytes() in src/features/assessments/domain.ts.
const maxUploadMb = (() => {
  const n = Number(process.env.MAX_FILE_SIZE_MB);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 10;
})();

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: `${maxUploadMb + 1}mb` },
  },
  // Cache Components is intentionally off: this app is almost entirely
  // authenticated and dynamic, so it would only force <Suspense> boundaries
  // around every cookie/database read without any caching benefit.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
