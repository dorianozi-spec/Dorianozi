import type { Frist } from "@/lib/team";
import { datum } from "@/lib/format";

const STIL = { ueberfaellig: "bg-red-100 text-red-800", bald: "bg-amber-100 text-amber-800", ok: "bg-slate-100 text-slate-600" };

export function FristChip({ f, kurz }: { f: Frist; kurz?: boolean }) {
  const wann = f.tage < 0 ? `seit ${-f.tage} T.` : f.tage === 0 ? "heute" : `in ${f.tage} T.`;
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STIL[f.status]}`}>
      {f.was} {kurz ? wann : `${datum(f.am)}${f.status !== "ok" ? ` (${wann})` : ""}`}
    </span>
  );
}
