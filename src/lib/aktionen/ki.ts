"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { protokoll } from "@/lib/protokoll";
import { kiAktiv, rechnungLesen, positionenVorschlagen } from "@/lib/ki";
import { dateiSpeichern, ERLAUBT, MAX_GROESSE, SpeicherVoll } from "@/lib/dateien";
import { bildZuGross } from "@/lib/bild-bereinigen";
import { belegKontingentErreicht } from "@/lib/kontingent";
import { dateiTyp } from "@/lib/datei-pruefen";
import { kalkulationsBasis } from "@/lib/einstellungen";
import { AUSGABE_KATEGORIEN, katalogVk, rund, type Position } from "@/lib/kalkulation";
import type { FormZustand } from "@/components/formular";

/** Foto/PDF einer Eingangsrechnung hochladen → KI liest aus → Ausgabe wird angelegt (zum Prüfen). */
export async function rechnungScannen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const datei = fd.get("datei");
  if (!(datei instanceof File) || datei.size === 0) return { fehler: "Bitte ein Foto oder PDF der Rechnung auswählen." };
  if (datei.size > MAX_GROESSE) return { fehler: "Die Datei ist größer als 15 MB." };
  const inhalt = Buffer.from(await datei.arrayBuffer());
  // Dateiart am Inhalt erkennen, nicht an der Angabe des Browsers
  const echt = dateiTyp(inhalt);
  if (!echt || !ERLAUBT[echt.typ]) return { fehler: "Nur PDF, JPG, PNG oder WebP." };
  // Belege bleiben unverändert (Aufbewahrungspflicht) – nur Pixel-Flut abweisen
  const zuGross = bildZuGross(inhalt);
  if (zuGross) return { fehler: zuGross };
  if (belegKontingentErreicht(b.id)) return { fehler: "Tagesgrenze für Belege erreicht. Bitte morgen weitermachen." };
  const name = (datei.name || "beleg").replace(/\.[a-z0-9]{1,5}$/i, "");
  let pfad: string;
  try {
    pfad = await dateiSpeichern(inhalt, `belege/${new Date().toISOString().slice(0, 7)}`, `${name}.${echt.endung}`);
  } catch (e) {
    if (e instanceof SpeicherVoll) return { fehler: e.message };
    throw e;
  }
  let id: string;
  if (kiAktiv()) {
    let r;
    try {
      r = await rechnungLesen(inhalt, echt.typ, AUSGABE_KATEGORIEN);
    } catch (e) {
      return { fehler: `KI konnte die Rechnung nicht lesen (${e instanceof Error ? e.message : "Fehler"}). Die Datei ist gespeichert – bitte von Hand erfassen.` };
    }
    const mwst = r.mwstSatz ?? 19;
    const netto = r.netto ?? (r.brutto !== null ? rund(r.brutto / (1 + mwst / 100)) : 0);
    const brutto = r.brutto ?? rund(netto * (1 + mwst / 100));
    const datum = r.datum && /^\d{4}-\d{2}-\d{2}$/.test(r.datum) ? new Date(`${r.datum}T12:00:00Z`) : new Date();
    const a = await db.ausgabe.create({
      data: { datum, lieferant: r.lieferant || "Unbekannt", rechnungsNr: r.rechnungsNr, kategorie: AUSGABE_KATEGORIEN.includes(r.kategorie) ? r.kategorie : "Sonstiges", netto, mwstSatz: mwst, brutto, datei: pfad, notiz: `${r.istRechnung ? "" : "⚠ Evtl. keine Rechnung – bitte prüfen. "}KI: ${r.beschreibung}`, projektId: (fd.get("projektId") as string) || null },
    });
    id = a.id;
  } else {
    const a = await db.ausgabe.create({ data: { datum: new Date(), lieferant: "Bitte ergänzen", netto: 0, brutto: 0, datei: pfad } });
    id = a.id;
  }
  await protokoll(b.id, "Beleg hochgeladen", "Ausgabe", id);
  redirect(`/finanzen/ausgaben/${id}?neu=1`);
}

/** Angebotspositionen aus einer freien Beschreibung vorschlagen lassen. */
export async function kiPositionen(text: string): Promise<{ positionen?: Position[]; hinweis?: string; fehler?: string }> {
  await requireBenutzer(DARF_BEARBEITEN);
  if (!kiAktiv()) return { fehler: "KI ist nicht eingerichtet." };
  if (text.trim().length < 10) return { fehler: "Bitte etwas genauer beschreiben, was angeboten werden soll." };
  const [k, katalog] = await Promise.all([kalkulationsBasis(), db.material.findMany({ where: { aktiv: true } })]);
  try {
    return await positionenVorschlagen(
      text.slice(0, 8000),
      katalog.map((m) => ({ id: m.id, bezeichnung: m.bezeichnung, einheit: m.einheit, vk: katalogVk(m, k.gespeichert.materialAufschlagProzent) })),
      k.satz,
    );
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : "KI-Fehler" };
  }
}
