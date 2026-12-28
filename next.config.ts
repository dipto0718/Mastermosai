import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const database = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
/** The reader for printed text in photos, which the browser downloads only when it is needed. */
const reader = ["tesseract.js@v7.0.0/", "tesseract.js-core@v7.0.0/", "@tesseract.js-data/"].map((p) => `https://cdn.jsdelivr.net/npm/${p}`).join(" ");

/** What a page may load and talk to. Everything not listed is refused by the browser. */
const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js starts pages with small inline scripts; a per-request code for them would rule out ready-made pages.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${reader}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob: ${reader} ${database}${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The saved dev cache goes stale between runs and then reloads every page without end. Starting fresh is slower but works.
    turbopackFileSystemCacheForDev: false,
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
