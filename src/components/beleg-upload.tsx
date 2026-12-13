"use client";
import { useState } from "react";
import { Formular, Absenden, type FormZustand } from "./formular";
import { Zeichen } from "./symbole";

export function BelegUpload({ action, ki, projekte }: { action: (p: FormZustand, fd: FormData) => Promise<FormZustand>; ki: boolean; projekte: { id: string; text: string }[] }) {
  const [name, setName] = useState<string | null>(null);
  return (
    <Formular action={action} className="karte max-w-xl space-y-4">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-oz-500 hover:bg-oz-50">
        <Zeichen name="dokumente" className="h-9 w-9 text-slate-500" />
        <span className="font-medium">{name ?? "Foto aufnehmen oder PDF auswählen"}</span>
        <span className="text-sm text-slate-500">PDF, JPG oder PNG, bis 15 MB</span>
        <input type="file" name="datei" accept="application/pdf,image/*" capture="environment" className="sr-only" onChange={(e) => setName(e.target.files?.[0]?.name ?? null)} required />
      </label>
      {projekte.length > 0 && (
        <label className="block"><span className="label">Zu Auftrag (optional)</span>
          <select name="projektId" className="feld"><option value="">–</option>{projekte.map((p) => <option key={p.id} value={p.id}>{p.text}</option>)}</select>
        </label>
      )}
      <Absenden className="btn-primaer w-full py-3">{ki ? "Hochladen & von KI auslesen lassen" : "Hochladen"}</Absenden>
      <p className="text-xs text-slate-500">{ki ? "Die KI liest Lieferant, Datum, Nummer und Beträge. Sie prüfen danach kurz und speichern." : "KI ist nicht eingerichtet – Sie tragen die Werte danach selbst ein."} Die Datei wird verschlüsselt übertragen und nachts mitgesichert.</p>
    </Formular>
  );
}
