import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { THEMA_SKRIPT } from "@/components/thema";

export const metadata: Metadata = {
  title: "OZ Kälte CRM",
  description: "CRM der OZ Kälte & Klimatechnik GmbH",
  appleWebApp: { capable: true, title: "OZ CRM", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0077d6", width: "device-width", initialScale: 1 };

// Jede Seite wird pro Aufruf erzeugt (headers()), damit sie die Nonce der Content-Security-Policy trägt (src/proxy.ts).
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="de" suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEMA_SKRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
