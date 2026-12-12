import type { NextConfig } from "next";

// Content-Security-Policy: Der Browser lädt Skripte, Bilder, Schriften usw. nur vom CRM selbst.
// Fremde Seiten dürfen das CRM nicht einbetten (Schutz vor Clickjacking), Formulare und
// Datenverbindungen gehen nur an das CRM. 'unsafe-inline' ist nötig, weil Next.js kleine
// Skripte direkt in die Seite schreibt; Fremd-Skripte bleiben trotzdem gesperrt.
// Eigene PDF-Vorschauen im CRM brauchen frame-src/frame-ancestors 'self'.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pdfkit"],
  // Fotos/PDFs von Rechnungen hochladen (Standard wäre 1 MB)
  experimental: { serverActions: { bodySizeLimit: "16mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
