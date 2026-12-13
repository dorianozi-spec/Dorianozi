"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { LogbuchArt, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer } from "@/lib/auth";
import { darfAnlage, darfEinsatz, darfStandort } from "@/lib/objektrechte";
import { encrypt } from "@/lib/crypto";
import { datum as datumAus, text, zahl } from "@/lib/formdaten";
import { DEFINITIONEN, datenAusForm, dichtheitAus, ergebnisVon, type ProtokollTyp } from "@/lib/protokolle";
import { protokoll } from "@/lib/protokoll";
import type { FormZustand } from "@/components/formular";

function bild(fd: FormData, name: string): string | null {
  const v = fd.get(name);
  if (typeof v !== "string" || !v.startsWith("data:image/png;base64,")) return null;
  if (v.length > 400_000) return null; // Schutz vor übergroßen Daten
  return v;
}

export async function protokollSpeichern(standortId: string, anlageId: string | null, typ: ProtokollTyp, projektIdVorgabe: string | null, einsatzId: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const def = DEFINITIONEN[typ];
  if (!def) return { fehler: "Unbekannter Protokolltyp." };
  if (def.braucheAnlage && !anlageId) return { fehler: "Dieses Protokoll gehört zu einer Anlage." };

  const standort = await db.standort.findUnique({ where: { id: standortId } });
  // Monteure: nur für eigene Einsätze bzw. Standorte ihrer Einsätze
  if (!standort || !(await (einsatzId ? darfEinsatz(b, einsatzId) : darfStandort(b, standortId)))) return { fehler: "Standort nicht gefunden." };
  const anlage = anlageId ? await db.anlage.findFirst({ where: { id: anlageId, standortId } }) : null;
  if (anlageId && !anlage) return { fehler: "Anlage nicht gefunden." };

  // Auftragsmappe eines Einsatzes: unterschrieben wird am Ende einmal für alle Protokolle
  const einsatz = einsatzId ? await db.einsatz.findUnique({ where: { id: einsatzId }, select: { id: true, projektId: true, abgeschlossenAm: true } }) : null;
  if (einsatzId && !einsatz) return { fehler: "Einsatz nicht gefunden." };
  if (einsatz?.abgeschlossenAm) return { fehler: "Dieser Einsatz ist bereits vom Kunden unterschrieben und abgeschlossen." };
  const projektId = projektIdVorgabe ?? einsatz?.projektId ?? null;

  const { daten, fehler } = datenAusForm(def, fd);
  if (fehler) return { fehler };
  const am = datumAus(fd, "datum") ?? new Date();
  const unterschriftMonteur = bild(fd, "unterschriftMonteur");
  if (!unterschriftMonteur && !einsatz) return { fehler: "Bitte als Monteur unterschreiben." };

  const dicht = dichtheitAus(typ, daten);
  const ergebnis = ergebnisVon(typ, daten);
  const person = { benutzerId: b.id, personName: b.name, sachkundeNr: b.sachkundeNr };

  const neu = await db.$transaction(async (tx) => {
    const p = await tx.protokolleintrag.create({
      data: {
        typ,
        standortId,
        anlageId: anlage?.id ?? null,
        monteurId: b.id,
        monteurName: b.name,
        sachkundeNr: b.sachkundeNr,
        datum: am,
        daten: encrypt(JSON.stringify(daten))!,
        ergebnis,
        unterschriftKunde: encrypt(bild(fd, "unterschriftKunde")),
        unterschriftMonteur: encrypt(unterschriftMonteur),
        unterzeichner: text(fd, "unterzeichner"),
        projektId,
        einsatzId: einsatz?.id ?? null,
      },
    });

    if (anlage) {
      const eintraege: Prisma.LogbuchEintragCreateManyInput[] = [];
      const basis = { anlageId: anlage.id, datum: am, protokollNr: p.nummer, kaeltemittel: anlage.kaeltemittel, ...person };
      if (dicht) eintraege.push({ ...basis, art: "PRUEFUNG", text: `Dichtheitsprüfung: ${dicht}${daten.methode ? ` (${daten.methode})` : ""}${daten.leckstelle ? ` – Leckstelle: ${daten.leckstelle}` : ""}` });
      if (typ === "WARTUNG_KLIMA" || typ === "WARTUNG_KAELTE") eintraege.push({ ...basis, art: "WARTUNG", text: `Wartung durchgeführt – ${ergebnis}` });
      if (typ === "INBETRIEBNAHME") eintraege.push({ ...basis, art: "SONSTIGES", mengeKg: typeof daten.gesamtfuellungKg === "number" ? daten.gesamtfuellungKg : null, text: `Inbetriebnahme – ${ergebnis}${daten.pruefdruck ? `, Druckprüfung ${daten.pruefdruck} bar` : ""}${daten.endvakuum ? `, Vakuum ${daten.endvakuum} mbar` : ""}` });
      if (typeof daten.nachgefuelltKg === "number" && daten.nachgefuelltKg > 0)
        eintraege.push({ ...basis, art: "NACHFUELLUNG", mengeKg: daten.nachgefuelltKg, text: "Kältemittel nachgefüllt" });
      if (typeof daten.zurueckgewonnenKg === "number" && daten.zurueckgewonnenKg > 0)
        eintraege.push({ ...basis, art: "RUECKGEWINNUNG", mengeKg: daten.zurueckgewonnenKg, text: "Kältemittel zurückgewonnen" });
      if (typ === "ARBEITSBERICHT") eintraege.push({ ...basis, art: "REPARATUR", text: `Arbeitsbericht: ${String(daten.taetigkeit ?? "").slice(0, 200)}` });
      if (eintraege.length) await tx.logbuchEintrag.createMany({ data: eintraege });

      const update: Prisma.AnlageUpdateInput = {};
      if (dicht && (!anlage.letzteDichtheitspruefung || anlage.letzteDichtheitspruefung < am)) update.letzteDichtheitspruefung = am;
      if ((typ === "WARTUNG_KLIMA" || typ === "WARTUNG_KAELTE") && (!anlage.letzteWartung || anlage.letzteWartung < am)) update.letzteWartung = am;
      if (typ === "INBETRIEBNAHME") {
        if (!anlage.inbetriebnahme) update.inbetriebnahme = am;
        if (typeof daten.gesamtfuellungKg === "number" && daten.gesamtfuellungKg > 0) update.fuellmengeKg = daten.gesamtfuellungKg;
      }
      if (Object.keys(update).length) await tx.anlage.update({ where: { id: anlage.id }, data: update });
    }
    return p;
  });

  await protokoll(b.id, "erstellt", "Protokoll", neu.id, `${def.kurz} Nr. ${neu.nummer}`);
  revalidatePath("/");
  if (projektId) revalidatePath(`/auftraege/${projektId}`);
  if (einsatz) {
    revalidatePath(`/plantafel/${einsatz.id}`);
    redirect(`/plantafel/${einsatz.id}?gespeichert=${typ}`);
  }
  redirect(`/protokolle/${neu.id}?neu=1`);
}

const LOGBUCH_ARTEN: LogbuchArt[] = ["PRUEFUNG", "WARTUNG", "NACHFUELLUNG", "RUECKGEWINNUNG", "REPARATUR", "SONSTIGES"];

export async function logbuchEintragen(anlageId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const art = String(fd.get("art")) as LogbuchArt;
  if (!LOGBUCH_ARTEN.includes(art)) return { fehler: "Bitte eine Art wählen." };
  const t = text(fd, "text");
  if (!t) return { fehler: "Bitte beschreiben, was gemacht wurde." };
  const anlage = (await darfAnlage(b, anlageId)) ? await db.anlage.findUnique({ where: { id: anlageId } }) : null;
  if (!anlage) return { fehler: "Anlage nicht gefunden." };
  const mengeKg = zahl(fd, "mengeKg");
  await db.logbuchEintrag.create({
    data: { anlageId, art, text: t, mengeKg, kaeltemittel: anlage.kaeltemittel, datum: datumAus(fd, "datum") ?? new Date(), benutzerId: b.id, personName: b.name, sachkundeNr: b.sachkundeNr },
  });
  await protokoll(b.id, "Logbuch-Eintrag", "Anlage", anlageId, art);
  revalidatePath(`/anlagen/${anlageId}/logbuch`);
  return { ok: "Eintrag gespeichert." };
}

export async function sachkundeSpeichern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  await db.benutzer.update({ where: { id: b.id }, data: { sachkundeNr: text(fd, "sachkundeNr") } });
  revalidatePath("/einstellungen");
  return { ok: "Gespeichert. Die Nummer erscheint ab jetzt auf deinen Protokollen." };
}
