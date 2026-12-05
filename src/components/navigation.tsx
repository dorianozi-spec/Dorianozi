"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { Punkt } from "@/lib/menue";
import { ThemaUmschalter } from "./thema";

const BALD: [string, string][] = [];

function aktiv(pfad: string, href: string) {
  if (href === "/personal" && pfad.startsWith("/personal/bewerbungen")) return false;
  return href === "/" ? pfad === "/" : pfad.startsWith(href);
}

export function Navigation({ punkte, name, rolle, abmelden }: { punkte: Punkt[]; name: string; rolle: string; abmelden: () => Promise<void> }) {
  const pfad = usePathname();
  return (
    <>
      {/* Desktop: Seitenleiste */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-flaeche md:flex">
        <div className="border-b border-slate-200 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-hell.png" alt="OZ Kälte & Klimatechnik" className="h-9 w-auto" />
        </div>
        <nav className="flex-1 overflow-y-auto p-3">
          {punkte.map((p, i) => (
            <div key={p.href}>
              {p.gruppe && p.gruppe !== punkte[i - 1]?.gruppe && <div className="mb-1 mt-5 px-3 text-xs font-medium uppercase tracking-wide text-slate-400">{p.gruppe}</div>}
              <Link href={p.href}
                className={`mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 ${aktiv(pfad, p.href) ? "bg-oz-50 font-medium text-oz-700" : "text-slate-700 hover:bg-slate-100"}`}>
                <span className="w-5 text-center">{p.icon}</span>{p.text}
              </Link>
            </div>
          ))}
          {BALD.length > 0 && <div className="mt-6 px-3 text-xs font-medium uppercase tracking-wide text-slate-400">Demnächst</div>}
          {BALD.map(([t, e]) => (
            <div key={t} className="flex items-center justify-between px-3 py-1.5 text-sm text-slate-400" title={`Kommt in ${e}`}>
              {t}<span className="text-[10px]">{e}</span>
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{name}</div>
          <div className="mb-2 text-slate-500">{rolle}</div>
          <div className="flex items-center justify-between gap-2">
            <form action={abmelden}><button className="text-oz-600 hover:underline">Abmelden</button></form>
            <ThemaUmschalter kompakt />
          </div>
        </div>
      </aside>

      {/* Handy: Leiste unten */}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-flaeche pb-[env(safe-area-inset-bottom)] md:hidden">
        {punkte.filter((p) => p.handy).map((p) => (
          <Link key={p.href} href={p.href}
            className={`flex flex-1 flex-col items-center py-2 text-xs ${aktiv(pfad, p.href) ? "text-oz-600" : "text-slate-500"}`}>
            <span className="text-xl">{p.icon}</span>{p.text}
          </Link>
        ))}
        <Link href="/mehr" className={`flex flex-1 flex-col items-center py-2 text-xs ${pfad === "/mehr" || !punkte.some((p) => p.handy && aktiv(pfad, p.href)) ? "text-oz-600" : "text-slate-500"}`}>
          <span className="text-xl">☰</span>Mehr
        </Link>
      </nav>
    </>
  );
}
