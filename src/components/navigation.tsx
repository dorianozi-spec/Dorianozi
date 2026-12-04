"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Punkt = { href: string; text: string; icon: string };

const BALD = [
  ["Protokolle (Handy)", "Etappe 2"],
  ["Kalender & Team", "Etappe 3"],
  ["Personal", "Etappe 3"],
  ["KFZ", "Etappe 3"],
  ["Versicherungen", "Etappe 3"],
  ["Kalkulation", "Etappe 4"],
  ["Finanzen", "Etappe 4"],
  ["KI-Assistentin", "Etappe 5"],
  ["Telefon", "Etappe 6"],
];

function aktiv(pfad: string, href: string) {
  return href === "/" ? pfad === "/" : pfad.startsWith(href);
}

export function Navigation({ punkte, name, rolle, abmelden }: { punkte: Punkt[]; name: string; rolle: string; abmelden: () => Promise<void> }) {
  const pfad = usePathname();
  return (
    <>
      {/* Desktop: Seitenleiste */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-9 w-9" />
          <div className="leading-tight">
            <div className="font-semibold">OZ Kälte CRM</div>
            <div className="text-xs text-slate-500">Kälte & Klimatechnik</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3">
          {punkte.map((p) => (
            <Link key={p.href} href={p.href}
              className={`mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 ${aktiv(pfad, p.href) ? "bg-oz-50 font-medium text-oz-700" : "text-slate-700 hover:bg-slate-100"}`}>
              <span className="w-5 text-center">{p.icon}</span>{p.text}
            </Link>
          ))}
          <div className="mt-6 px-3 text-xs font-medium uppercase tracking-wide text-slate-400">Demnächst</div>
          {BALD.map(([t, e]) => (
            <div key={t} className="flex items-center justify-between px-3 py-1.5 text-sm text-slate-400" title={`Kommt in ${e}`}>
              {t}<span className="text-[10px]">{e}</span>
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{name}</div>
          <div className="mb-2 text-slate-500">{rolle}</div>
          <form action={abmelden}><button className="text-oz-600 hover:underline">Abmelden</button></form>
        </div>
      </aside>

      {/* Handy: Leiste unten */}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {punkte.map((p) => (
          <Link key={p.href} href={p.href}
            className={`flex flex-1 flex-col items-center py-2 text-xs ${aktiv(pfad, p.href) ? "text-oz-600" : "text-slate-500"}`}>
            <span className="text-xl">{p.icon}</span>{p.text}
          </Link>
        ))}
      </nav>
    </>
  );
}
