"use client";
// Kunde suchen – oder einfach neue Kundendaten eintippen. Der Kunde wird beim Weiter automatisch angelegt.
import { useMemo, useState } from "react";

export type KundeKurz = { id: string; nr: number; name: string; ort: string | null; plz: string | null; strasse: string | null };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export function KundeWaehlen({ kunden, start }: { kunden: KundeKurz[]; start?: string }) {
  const [gewaehlt, setGewaehlt] = useState<KundeKurz | null>(kunden.find((k) => k.id === start) ?? null);
  const [suche, setSuche] = useState("");
  const [neu, setNeu] = useState(false);
  const [typ, setTyp] = useState<"PRIVAT" | "GEWERBE">("PRIVAT");
  const [n, setN] = useState({ firma: "", vorname: "", nachname: "", plz: "" });

  const treffer = useMemo(() => {
    const q = norm(suche);
    if (q.length < 2) return [];
    return kunden.filter((k) => norm(`${k.nr} ${k.name} ${k.ort ?? ""}`).includes(q)).slice(0, 8);
  }, [suche, kunden]);

  // Dublettenprüfung beim Eintippen eines neuen Kunden
  const aehnlich = useMemo(() => {
    const name = norm(typ === "GEWERBE" ? n.firma : `${n.vorname}${n.nachname}`);
    const nach = norm(n.nachname);
    if (name.length < 3 && nach.length < 3) return [];
    return kunden.filter((k) => {
      const kn = norm(k.name);
      return (name.length >= 3 && (kn.includes(name) || name.includes(kn))) || (nach.length >= 3 && kn.includes(nach) && (!n.plz || k.plz === n.plz));
    }).slice(0, 4);
  }, [n, typ, kunden]);

  if (gewaehlt) {
    return (
      <div className="rounded-lg border border-oz-100 bg-oz-50 p-3">
        <input type="hidden" name="kundeId" value={gewaehlt.id} />
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-medium">{gewaehlt.name}</div>
            <div className="text-sm text-slate-600">Kd-Nr. {gewaehlt.nr}{gewaehlt.strasse ? ` · ${gewaehlt.strasse}` : ""}{gewaehlt.ort ? `, ${[gewaehlt.plz, gewaehlt.ort].filter(Boolean).join(" ")}` : ""}</div>
          </div>
          <button type="button" onClick={() => setGewaehlt(null)} className="text-sm text-oz-600 hover:underline">ändern</button>
        </div>
      </div>
    );
  }

  if (neu) {
    const f = (k: keyof typeof n | "anrede" | "strasse" | "ort" | "email" | "telefon", label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, breit = false) => (
      <label className={`block ${breit ? "sm:col-span-2" : ""}`}><span className="label">{label}</span>
        <input name={`neu_${k}`} className="feld" {...(k in n ? { value: n[k as keyof typeof n], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setN({ ...n, [k]: e.target.value }) } : {})} {...extra} />
      </label>
    );
    return (
      <div className="space-y-3 rounded-lg border border-slate-200 p-4">
        <input type="hidden" name="neuerKunde" value="1" />
        <input type="hidden" name="neu_typ" value={typ} />
        <div className="flex items-center justify-between">
          <div className="font-medium">Neuer Kunde</div>
          <button type="button" onClick={() => setNeu(false)} className="text-sm text-oz-600 hover:underline">← doch suchen</button>
        </div>
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm">
          {(["PRIVAT", "GEWERBE"] as const).map((t) => <button key={t} type="button" onClick={() => setTyp(t)} className={`rounded-md px-3 py-1 ${typ === t ? "bg-flaeche font-medium shadow-sm" : "text-slate-600"}`}>{t === "PRIVAT" ? "Privat" : "Gewerbe"}</button>)}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {typ === "GEWERBE" && f("firma", "Firma *", { required: true }, true)}
          {f("anrede", "Anrede", { placeholder: "Herr / Frau", list: "anreden" })}
          <datalist id="anreden"><option value="Herr" /><option value="Frau" /></datalist>
          <div className="hidden sm:block" />
          {f("vorname", "Vorname")}
          {f("nachname", typ === "PRIVAT" ? "Nachname *" : "Ansprechpartner Nachname", typ === "PRIVAT" ? { required: true } : {})}
          {f("strasse", "Straße & Hausnummer", {}, true)}
          {f("plz", "PLZ", { inputMode: "numeric" })}
          {f("ort", "Ort")}
          {f("email", "E-Mail", { type: "email" })}
          {f("telefon", "Telefon", { type: "tel" })}
        </div>
        {aehnlich.length > 0 && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm">
            <div className="mb-1 font-medium text-amber-900">Gibt es den Kunden schon?</div>
            {aehnlich.map((k) => (
              <button key={k.id} type="button" onClick={() => { setGewaehlt(k); setNeu(false); }} className="block w-full rounded px-2 py-1 text-left hover:bg-amber-100">
                {k.name} <span className="text-slate-500">· Kd-Nr. {k.nr}{k.ort ? ` · ${k.ort}` : ""}</span> <span className="text-oz-700">→ diesen nehmen</span>
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">Der Kunde wird beim Weiter automatisch angelegt.</p>
      </div>
    );
  }

  return (
    <div>
      <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name, Firma, Ort oder Kundennummer …" className="feld" autoComplete="off" />
      {treffer.length > 0 && (
        <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-flaeche">
          {treffer.map((k) => (
            <li key={k.id}><button type="button" onClick={() => setGewaehlt(k)} className="w-full px-3 py-2 text-left hover:bg-oz-50">{k.name} <span className="text-sm text-slate-500">· {k.nr}{k.ort ? ` · ${k.ort}` : ""}</span></button></li>
          ))}
        </ul>
      )}
      {suche.length >= 2 && treffer.length === 0 && <p className="mt-1 text-sm text-slate-500">Kein Kunde gefunden.</p>}
      <button type="button" onClick={() => { const t = suche.trim().split(/\s+/); setN(t.length > 1 ? { ...n, vorname: t.slice(0, -1).join(" "), nachname: t.at(-1)! } : { ...n, nachname: suche.trim() }); setNeu(true); }} className="mt-2 text-sm font-medium text-oz-600 hover:underline">
        + Neuen Kunden direkt eintippen{suche.trim() ? ` („${suche.trim()}“)` : ""}
      </button>
    </div>
  );
}
