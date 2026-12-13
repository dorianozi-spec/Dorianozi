"use client";
// Unternavigation im Bereich Sicherheit › Datenschutz (eine Ebene, als Reiterleiste wie in den Akten).
import Link from "next/link";
import { usePathname } from "next/navigation";

const PUNKTE = [
  { href: "/datenschutz", text: "Übersicht" },
  { href: "/datenschutz/anfragen", text: "Anfragen von Betroffenen" },
  { href: "/datenschutz/loeschfristen", text: "Löschfristen" },
  { href: "/datenschutz/vorfaelle", text: "Datenpannen" },
  { href: "/datenschutz/dienste", text: "Externe Dienste" },
  { href: "/datenschutz/verzeichnis", text: "Datenverzeichnis" },
];

export function DatenschutzMenue() {
  const pfad = usePathname();
  const aktiv = PUNKTE.filter((p) => pfad === p.href || pfad.startsWith(p.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Datenschutz" className="reiter mb-6">
      {PUNKTE.map((p) => (
        <Link key={p.href} href={p.href} aria-current={aktiv === p.href ? "page" : undefined}>{p.text}</Link>
      ))}
    </nav>
  );
}
