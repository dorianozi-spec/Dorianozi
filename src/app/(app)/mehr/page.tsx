import Link from "next/link";
import { requireBenutzer } from "@/lib/auth";
import { bereicheFuer, handyAktiv, handyLeiste } from "@/lib/bereiche";
import { abmeldenAktion } from "../../login/actions";
import { ThemaUmschalter } from "@/components/thema";
import { Zeichen } from "@/components/symbole";

// Handy: alle Bereiche, die nicht in der unteren Leiste stehen, mit ihren Reitern.
export default async function Mehr() {
  const b = await requireBenutzer();
  const alle = bereicheFuer(b.rolle);
  const unten = handyLeiste(b.rolle, alle);
  // Bereiche, die schon ganz in der unteren Leiste stecken, nicht noch einmal zeigen
  const bereiche = alle.filter((x) => !unten.some((u) => u.bereich === x.id) && !x.reiter.every((r) => handyAktiv(r.href, unten)));
  return (
    <>
      <h1 className="mb-4 text-[26px] font-bold">Alle Bereiche</h1>
      <ul className="flaeche-plan divide-y divide-slate-100">
        {bereiche.map((x) => (
          <li key={x.id} className="px-4 py-3">
            <Link href={x.href} className="flex min-h-10 items-center gap-3 font-semibold">
              <Zeichen name={x.zeichen} className="h-5 w-5 text-oz-700" />{x.text}
              <Zeichen name="weiter" className="ml-auto h-4 w-4 text-slate-500" />
            </Link>
            {x.reiter.length > 1 && (
              <div className="ml-8 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {x.reiter.map((r) => <Link key={r.href} href={r.href} className="py-1 text-slate-600 hover:text-oz-700">{r.text}</Link>)}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-center justify-between gap-3 rounded-[var(--radius-gross)] border border-slate-200 bg-flaeche p-4"><span className="font-semibold">Darstellung</span><ThemaUmschalter /></div>
      <form action={abmeldenAktion} className="mt-4"><button className="btn-zweit w-full"><Zeichen name="abmelden" className="h-4 w-4" />Abmelden ({b.name})</button></form>
    </>
  );
}
