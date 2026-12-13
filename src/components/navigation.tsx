"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { bereichVon, reiterVon, LISTEN, type SichtbarerBereich } from "@/lib/bereiche";
import { ThemaUmschalter } from "./thema";
import { Zeichen } from "./symbole";

type Props = { bereiche: SichtbarerBereich[]; handy: string[]; name: string; rolle: string; abmelden: () => Promise<void> };

/** Hauptnavigation: links eine dunkle Leiste (Computer/Tablet quer), unten eine Leiste mit 5 Knöpfen (Handy). */
export function Navigation({ bereiche, handy, name, rolle, abmelden }: Props) {
  const pfad = usePathname();
  const aktiv = bereichVon(pfad, bereiche)?.id;
  const unten = handy.map((id) => bereiche.find((b) => b.id === id)).filter((b): b is SichtbarerBereich => !!b);
  const mehrAktiv = !unten.some((b) => b.id === aktiv);
  return (
    <>
      <a href="#inhalt" className="sr-only z-50 rounded-md bg-flaeche px-4 py-2 font-semibold text-oz-700 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Zum Inhalt springen</a>

      {/* Computer / Tablet: Seitenleiste */}
      <aside className="leiste fixed inset-y-0 left-0 z-20 hidden w-60 flex-col bg-leiste text-white lg:flex" aria-label="Hauptnavigation">
        <Link href="/" className="flex h-16 items-center px-5" aria-label="Zur Übersicht">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-dunkel.png" alt="OZ Kälte & Klimatechnik" className="h-8 w-auto" />
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 py-2">
          <ul className="space-y-0.5">
            {bereiche.map((b) => {
              const an = b.id === aktiv;
              return (
                <li key={b.id}>
                  <Link href={b.href} aria-current={an ? "page" : undefined}
                    className={`relative flex min-h-10 items-center gap-3 rounded-md px-3 text-[15px] ${an ? "bg-white/10 font-semibold text-white" : "text-white/75 hover:bg-white/5 hover:text-white"}`}>
                    {an && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-polar" aria-hidden />}
                    <Zeichen name={b.zeichen} className={`h-5 w-5 ${an ? "text-polar" : ""}`} />
                    {b.text}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-white/10 p-4 text-sm">
          <div className="truncate font-semibold">{name}</div>
          <div className="mb-3 text-white/65">{rolle}</div>
          <div className="flex items-center justify-between gap-2">
            <form action={abmelden}>
              <button className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1 text-white/80 hover:text-white"><Zeichen name="abmelden" className="h-4 w-4" />Abmelden</button>
            </form>
            <ThemaUmschalter kompakt dunkel />
          </div>
        </div>
      </aside>

      {/* Handy / Tablet hoch: Kopfzeile */}
      <header className="leiste sticky top-0 z-20 flex h-14 items-center justify-between bg-leiste px-4 text-white lg:hidden">
        <Link href="/" aria-label="Zur Übersicht">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-dunkel.png" alt="OZ Kälte & Klimatechnik" className="h-7 w-auto" />
        </Link>
        <span className="text-sm text-white/75">{bereiche.find((b) => b.id === aktiv)?.text}</span>
      </header>

      {/* Handy / Tablet hoch: untere Leiste */}
      <nav className="leiste fixed inset-x-0 bottom-0 z-20 flex border-t border-white/10 bg-leiste pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Hauptnavigation">
        {unten.map((b) => {
          const an = b.id === aktiv;
          return (
            <Link key={b.id} href={b.href} aria-current={an ? "page" : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${an ? "font-semibold text-polar" : "text-white/75"}`}>
              <Zeichen name={b.zeichen} className="h-6 w-6" />{b.text}
            </Link>
          );
        })}
        <Link href="/mehr" aria-current={pfad === "/mehr" ? "page" : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${mehrAktiv ? "font-semibold text-polar" : "text-white/75"}`}>
          <Zeichen name="mehr" className="h-6 w-6" />Mehr
        </Link>
      </nav>
    </>
  );
}

/** Reiterleiste eines Bereichs. Erscheint nur auf Listen-Seiten (nicht auf Detailseiten) und nur bei mehr als einem Reiter. */
export function BereichReiter({ bereiche }: { bereiche: SichtbarerBereich[] }) {
  const pfad = usePathname();
  const b = bereichVon(pfad, bereiche);
  if (!b || b.reiter.length < 2 || !LISTEN.has(pfad)) return null;
  const aktiv = reiterVon(pfad, b.reiter);
  return (
    <nav aria-label={`Bereich ${b.text}`} className="reiter mb-6">
      {b.reiter.map((r) => (
        <Link key={r.href} href={r.href} aria-current={aktiv?.href === r.href ? "page" : undefined}>{r.text}</Link>
      ))}
    </nav>
  );
}
