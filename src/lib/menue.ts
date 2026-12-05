import type { Rolle } from "@prisma/client";

export type Punkt = { href: string; text: string; icon: string; gruppe?: string; handy?: boolean };

/** Hauptmenü je Rolle. "handy" = in der unteren Leiste am Handy. */
export function menue(rolle: Rolle): Punkt[] {
  const buero = rolle !== "MONTEUR";
  const chef = rolle === "ADMIN";
  const p: (Punkt | false)[] = [
    { href: "/", text: "Übersicht", icon: "▦", handy: true },
    { href: "/plantafel", text: "Plantafel", icon: "📅", handy: true },
    { href: "/kunden", text: "Kunden", icon: "👥" },
    { href: "/anlagen", text: "Anlagen", icon: "❄" },
    { href: "/protokolle", text: "Protokolle", icon: "📋", handy: true },
    { href: "/zeiten", text: "Zeiten", icon: "⏱", handy: true },
    buero && { href: "/posteingang", text: "Posteingang", icon: "📥", gruppe: "Büro" },
    { href: "/anrufe", text: "Anrufe", icon: "📞", gruppe: "Büro" },
    buero && { href: "/projekte", text: "Projekte", icon: "🗂", gruppe: "Büro" },
    buero && { href: "/belege", text: "Angebote & Rechnungen", icon: "🧾", gruppe: "Büro" },
    chef && { href: "/finanzen", text: "Finanzen", icon: "📊", gruppe: "Büro" },
    chef && { href: "/kalkulation", text: "Kalkulation", icon: "🧮", gruppe: "Büro" },
    chef && { href: "/personal", text: "Personal", icon: "🧑‍🔧", gruppe: "Verwaltung" },
    chef && { href: "/personal/bewerbungen", text: "Bewerbungen", icon: "📨", gruppe: "Verwaltung" },
    { href: "/fahrzeuge", text: "Fahrzeuge", icon: "🚐", gruppe: "Verwaltung" },
    chef && { href: "/versicherungen", text: "Versicherungen", icon: "🛡", gruppe: "Verwaltung" },
    buero && { href: "/material", text: "Material & Preise", icon: "🧰", gruppe: "Verwaltung" },
    chef && { href: "/integrationen", text: "Integrationen", icon: "🔌", gruppe: "Verwaltung" },
    chef && { href: "/benutzer", text: "Benutzer", icon: "🔑", gruppe: "Verwaltung" },
    { href: "/einstellungen", text: "Konto", icon: "⚙", gruppe: "Verwaltung" },
  ];
  return p.filter(Boolean) as Punkt[];
}
