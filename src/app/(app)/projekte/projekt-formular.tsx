import { db } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { PROJEKT_STATUS_TEXT } from "@/lib/kalkulation";
import { projektSpeichern } from "@/lib/aktionen/projekte";
import { Formular, Absenden } from "@/components/formular";
import type { Projekt } from "@prisma/client";

export async function ProjektFormular({ projekt, kundeId }: { projekt?: Projekt; kundeId?: string }) {
  const kunden = await db.kunde.findMany({ include: { standorte: true }, orderBy: [{ firma: "asc" }, { nachname: "asc" }] });
  return (
    <Formular action={projektSpeichern.bind(null, projekt?.id ?? null)} className="karte max-w-2xl space-y-4">
      <label className="block"><span className="label">Titel *</span><input name="titel" defaultValue={projekt?.titel} required placeholder="z. B. Kühlraum-Erweiterung Markt Innenstadt" className="feld" /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="label">Kunde *</span>
          <select name="kundeId" defaultValue={projekt?.kundeId ?? kundeId ?? ""} required className="feld">
            <option value="" disabled>– bitte wählen –</option>
            {kunden.map((k) => <option key={k.id} value={k.id}>{kundenName(k)}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">Standort</span>
          <select name="standortId" defaultValue={projekt?.standortId ?? ""} className="feld">
            <option value="">–</option>
            {kunden.map((k) => k.standorte.length > 0 && <optgroup key={k.id} label={kundenName(k)}>{k.standorte.map((s) => <option key={s.id} value={s.id}>{s.bezeichnung}</option>)}</optgroup>)}
          </select>
        </label>
        <label className="block"><span className="label">Status</span>
          <select name="status" defaultValue={projekt?.status ?? "ANFRAGE"} className="feld">{Object.entries(PROJEKT_STATUS_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
      </div>
      <label className="block"><span className="label">Beschreibung / Anfrage 🔒</span><textarea name="beschreibung" rows={4} defaultValue={decrypt(projekt?.beschreibung) ?? ""} placeholder="Was will der Kunde? Maße, Wünsche, Termine …" className="feld" /></label>
      <Absenden>{projekt ? "Speichern" : "Projekt anlegen"}</Absenden>
    </Formular>
  );
}
