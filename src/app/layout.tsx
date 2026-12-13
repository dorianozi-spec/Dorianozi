import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import localFont from "next/font/local";
import { THEMA_SKRIPT } from "@/components/thema";

// Firmenschriften wie auf der Webseite, lokal ausgeliefert (SIL Open Font License, siehe src/app/schriften)
const text = localFont({ src: "./schriften/source-sans-3.woff2", weight: "200 900", variable: "--font-text", display: "swap" });
const ueberschrift = localFont({ src: "./schriften/archivo.woff2", weight: "650 800", variable: "--font-ueberschrift", display: "swap" });

export const metadata: Metadata = {
  title: "OZ Kälte CRM",
  description: "CRM der OZ Kälte & Klimatechnik GmbH",
  appleWebApp: { capable: true, title: "OZ CRM", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0b2a45", width: "device-width", initialScale: 1 };

// Jede Seite wird pro Aufruf erzeugt (headers()), damit sie die Nonce der Content-Security-Policy trägt (src/proxy.ts).
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="de" suppressHydrationWarning className={`${text.variable} ${ueberschrift.variable}`}>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEMA_SKRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
