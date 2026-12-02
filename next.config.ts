import type { NextConfig } from "next";

/**
 * Sitecore hosts that may embed this app in an iframe. The list matches
 * Sitecore's Blok Marketplace quickstart (registries/marketplace/next).
 */
const SITECORE_PARENT_ORIGINS = [
  "https://marketplace-app.sitecorecloud.io",
  "https://pages.sitecorecloud.io",
  "https://xmapps.sitecorecloud.io",
];

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy.
 * - frame-ancestors: only Sitecore may embed the app.
 * - connect-src: no outside hosts. All Sitecore calls go through the SDK (postMessage).
 * - 'unsafe-inline' for scripts is required by Next.js hydration without
 *   nonces; 'unsafe-eval' only in development for React Refresh.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  `frame-ancestors 'self' ${SITECORE_PARENT_ORIGINS.join(" ")}`,
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The app uses no next/image optimization, so Next.js never loads its optional
  // `sharp` dependency. package.json overrides it with an empty stub
  // (vendor/sharp-stub), keeping its LGPL-licensed libvips binaries out of the bundle.
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          // Security checklist: HSTS with max-age of at least one year.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
