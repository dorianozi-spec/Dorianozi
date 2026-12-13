import "server-only";
// Dublettensuche über alle Kunden. Kontaktdaten sind verschlüsselt gespeichert (zufälliger IV),
// deshalb wird im Speicher verglichen. Für einen Handwerksbetrieb (wenige tausend Kunden) schnell genug.
import { db } from "./db";
import { decrypt } from "./crypto";
import { kundenName } from "./format";
import { dublettenBewerten, type KundeVergleich } from "./dubletten-pruefen";
import type { Dublette } from "@/components/formular";

export async function dublettenSuchen(neu: Omit<KundeVergleich, "id">, ausser?: string): Promise<Dublette[]> {
  const [kunden, ap] = await Promise.all([
    db.kunde.findMany({ select: { id: true, kundennummer: true, typ: true, firma: true, vorname: true, nachname: true, plz: true, ort: true, email: true, telefon: true, mobil: true } }),
    db.ansprechpartner.findMany({ select: { kundeId: true, email: true, telefon: true } }),
  ]);
  const apJe = new Map<string, { emails: string[]; telefone: string[] }>();
  for (const a of ap) {
    const e = apJe.get(a.kundeId) ?? { emails: [], telefone: [] };
    const m = decrypt(a.email); if (m) e.emails.push(m);
    const t = decrypt(a.telefon); if (t) e.telefone.push(t);
    apJe.set(a.kundeId, e);
  }
  const alle: KundeVergleich[] = kunden.filter((k) => k.id !== ausser).map((k) => ({
    id: k.id, firma: k.firma, vorname: k.vorname, nachname: k.nachname, plz: k.plz, ort: k.ort,
    emails: [decrypt(k.email), ...(apJe.get(k.id)?.emails ?? [])],
    telefone: [decrypt(k.telefon), decrypt(k.mobil), ...(apJe.get(k.id)?.telefone ?? [])],
  }));
  const name = new Map(kunden.map((k) => [k.id, `${kundenName(k)} (Kd-Nr. ${k.kundennummer}${k.ort ? `, ${k.ort}` : ""})`]));
  return dublettenBewerten(neu, alle).map((t) => ({ id: t.id, text: name.get(t.id) ?? t.id, grund: t.gruende.join(", ") }));
}
