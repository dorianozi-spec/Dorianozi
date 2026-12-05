import type { Metadata, Viewport } from "next";
import "./globals.css";
import { THEMA_SKRIPT } from "@/components/thema";

export const metadata: Metadata = {
  title: "OZ Kälte CRM",
  description: "CRM der OZ Kälte & Klimatechnik GmbH",
  appleWebApp: { capable: true, title: "OZ CRM", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0077d6", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEMA_SKRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
