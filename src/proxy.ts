// Content-Security-Policy mit Nonce (Abschnitt 9 der Sicherheitsliste).
// Für jeden Seitenaufruf ein neuer Zufallswert ("Nonce"). Der Browser führt nur Skripte aus, die diesen
// Wert tragen (Next.js setzt ihn automatisch an seine Skripte, layout.tsx an das Farbschema-Skript).
// Eingeschleuste Skripte (z. B. über einen manipulierten Kundennamen) laufen also nicht, auch kein
// 'unsafe-inline' und kein 'unsafe-eval' mehr. Styles brauchen weiter 'unsafe-inline' (React style={…});
// das erlaubt keine Skripte.
// Gilt für alle Seiten, nicht für /api (dort setzt next.config.ts eine feste, strenge Richtlinie).
import { NextResponse, type NextRequest } from "next/server";
import { CSP_BERICHT_PFAD } from "@/lib/csp-bericht";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const entwicklung = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${entwicklung ? " 'unsafe-eval'" : ""}`,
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
    // Verstöße melden (ASVS 3.4.7): report-to für Chrome/Edge/Safari, report-uri für Firefox
    `report-uri ${CSP_BERICHT_PFAD}`,
    "report-to csp",
  ].join("; ");

  const kopf = new Headers(request.headers);
  kopf.set("x-nonce", nonce);
  kopf.set("Content-Security-Policy", csp);
  const antwort = NextResponse.next({ request: { headers: kopf } });
  antwort.headers.set("Content-Security-Policy", csp);
  antwort.headers.set("Reporting-Endpoints", `csp="${CSP_BERICHT_PFAD}"`);
  return antwort;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icon-|logo-).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
