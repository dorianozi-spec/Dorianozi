import Link from "next/link";
import type { Aufgabe } from "@/lib/aufgaben";

/** Liste automatischer Aufgaben (Startseite und Aufgaben-Seite). Punktfarbe = Dringlichkeit, Text sagt es zusätzlich. */
export function AufgabenListe({ liste }: { liste: Aufgabe[] }) {
  return (
    <ul className="-mx-2 divide-y divide-slate-100">
      {liste.map((a) => (
        <li key={a.id}>
          <Link href={a.href} className="flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-slate-50">
            <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${a.ton === "gefahr" ? "bg-red-600" : a.ton === "warnung" ? "bg-amber-500" : "bg-slate-300"}`} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug text-slate-900">{a.titel}</span>
              <span className="block text-sm text-slate-600">{a.unter}</span>
            </span>
            {a.ton === "gefahr" && <span className="sr-only">Dringend</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
