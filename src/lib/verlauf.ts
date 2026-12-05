import "server-only";
// Lückenloser Verlauf eines Auftrags: wer hat wann was gemacht.
// Quellen: Änderungsprotokoll (Projekt, Belege, Einsätze), Akte (Notizen/E-Mails/Dateien), Zeiterfassung.
import { db } from "./db";
import { BELEG_TEXT, PROJEKT_STATUS_TEXT } from "./kalkulation";
import { stundenText, stundenVon } from "./team";

export type VerlaufEintrag = { zeit: Date; wer: string; icon: string; text: string };

const STATUS_BELEG: Record<string, string> = { "Status OFFEN": "auf offen gesetzt", "Status STORNIERT": "storniert", "Status ABGELEHNT": "als abgelehnt markiert", "Status ANGENOMMEN": "als angenommen markiert" };

export async function projektVerlauf(projektId: string): Promise<VerlaufEintrag[]> {
  const [belege, einsaetze, zeiten, eintraege] = await Promise.all([
    db.beleg.findMany({ where: { projektId }, select: { id: true, art: true, nummer: true } }),
    db.einsatz.findMany({ where: { projektId }, select: { id: true, titel: true } }),
    db.zeiteintrag.findMany({ where: { projektId }, include: { mitarbeiter: { select: { vorname: true, nachname: true } } } }),
    db.projektEintrag.findMany({ where: { projektId, art: "NOTIZ" }, select: { erstelltAm: true, benutzerId: true } }),
  ]);
  const bMap = new Map(belege.map((b) => [b.id, b]));
  const eMap = new Map(einsaetze.map((e) => [e.id, e]));
  const log = await db.protokoll.findMany({
    where: { OR: [{ objekt: "Projekt", objektId: projektId }, { objekt: "Beleg", objektId: { in: [...bMap.keys()] } }, { objekt: "Einsatz", objektId: { in: [...eMap.keys()] } }] },
    include: { benutzer: { select: { name: true } } },
  });
  const benutzer = new Map((await db.benutzer.findMany({ select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  const v: VerlaufEintrag[] = [];
  for (const l of log) {
    const wer = l.benutzer?.name ?? "System";
    if (l.objekt === "Projekt") {
      const t =
        l.aktion === "Status geändert" ? `Status → ${PROJEKT_STATUS_TEXT[l.details as keyof typeof PROJEKT_STATUS_TEXT] ?? l.details}` :
        l.aktion.startsWith("angelegt") ? `Auftrag angelegt${l.aktion.includes("(") ? " " + l.aktion.slice(l.aktion.indexOf("(")) : ""}` :
        l.aktion === "geändert" ? "Auftragsdaten geändert" :
        `${l.aktion}${l.details ? `: ${l.details}` : ""}`;
      v.push({ zeit: l.zeitpunkt, wer, icon: l.aktion.includes("E-Mail") ? "✉" : l.aktion.includes("Datei") ? "📎" : l.aktion.includes("Status") ? "➜" : "🗂", text: t });
    } else if (l.objekt === "Beleg") {
      const b = bMap.get(l.objektId!)!;
      const name = `${BELEG_TEXT[b.art]}${b.nummer ? ` ${b.nummer}` : ""}`;
      const t = l.aktion === "angelegt" ? `${name} erstellt` : l.aktion === "festgeschrieben" ? `${name} fertiggestellt (Nummer vergeben)` : l.aktion === "bezahlt" ? `${name}: Zahlung erfasst` : l.aktion === "kopiert" ? `${name} als Kopie erstellt` : STATUS_BELEG[l.aktion] ? `${name} ${STATUS_BELEG[l.aktion]}` : `${name} ${l.aktion}`;
      if (l.aktion === "geändert") continue; // jedes Zwischenspeichern wäre zu viel
      v.push({ zeit: l.zeitpunkt, wer, icon: "🧾", text: t });
    } else {
      const e = eMap.get(l.objektId!)!;
      v.push({ zeit: l.zeitpunkt, wer, icon: "📅", text: `Einsatz „${e.titel}“ ${l.aktion === "angelegt" ? "eingeplant" : l.aktion}` });
    }
  }
  for (const z of zeiten) v.push({ zeit: z.ende ?? z.beginn, wer: `${z.mitarbeiter.vorname} ${z.mitarbeiter.nachname}`, icon: "⏱", text: z.ende ? `${stundenText(stundenVon(z))} gearbeitet${z.notiz ? ` – ${z.notiz}` : ""}` : "Arbeitszeit gestartet (läuft)" });
  for (const n of eintraege) v.push({ zeit: n.erstelltAm, wer: (n.benutzerId && benutzer.get(n.benutzerId)) || "–", icon: "✎", text: "Notiz geschrieben" });
  return v.sort((a, b) => b.zeit.getTime() - a.zeit.getTime());
}
