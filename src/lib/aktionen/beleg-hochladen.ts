"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { protokoll } from "@/lib/protokoll";
import { dateiSpeichern, ERLAUBT, MAX_GROESSE, SpeicherVoll } from "@/lib/dateien";
import { bildZuGross } from "@/lib/bild-bereinigen";
import { belegKontingentErreicht } from "@/lib/kontingent";
import { dateiTyp } from "@/lib/datei-pruefen";
import type { FormZustand } from "@/components/formular";

/** Foto/PDF einer Eingangsrechnung hochladen → Ausgabe wird angelegt, Werte trägt man danach selbst ein. */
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
  const a = await db.ausgabe.create({ data: { datum: new Date(), lieferant: "Bitte ergänzen", netto: 0, brutto: 0, datei: pfad, projektId: (fd.get("projektId") as string) || null } });
  const id = a.id;
  await protokoll(b.id, "Beleg hochgeladen", "Ausgabe", id);
  void import("@/lib/assistent/melden").then((m) => m.melden.eingangsrechnung({ lieferant: datei.name || "Beleg", herkunft: `hochgeladen von ${b.name}` }));
  redirect(`/finanzen/ausgaben/${id}?neu=1`);
}
