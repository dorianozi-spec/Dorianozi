import type { NextConfig } from "next";

// Sicherheits-Header für alle Antworten des CRM.
// Die Content-Security-Policy der Seiten kommt mit Nonce aus src/proxy.ts (ohne 'unsafe-inline' für Skripte).
// Für /api gilt die feste Richtlinie unten: Antworten sind Daten/Dateien, keine Seiten mit Skripten.
// Eigene PDF-Vorschauen im CRM brauchen frame-ancestors 'self'.
const apiCsp = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "report-uri /api/csp-bericht",
  "report-to csp",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Andere Seiten dürfen Bilder, Skripte und Dateien des CRM nicht einbinden
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // Wohin der Browser CSP-Verstöße meldet (src/app/api/csp-bericht)
  { key: "Reporting-Endpoints", value: 'csp="/api/csp-bericht"' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pdfkit"],
  // Fotos/PDFs von Rechnungen hochladen (Standard wäre 1 MB)
  experimental: { serverActions: { bodySizeLimit: "16mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: apiCsp }] },
    ];
  },
};

export default nextConfig;
