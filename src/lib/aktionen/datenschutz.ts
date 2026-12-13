"use server";
// Datenschutz-Modul: alle Aktionen nur für den Chef (ADMIN), jede Aktion wird mit Kategorie "datenschutz" protokolliert.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { DsArt, DsStatus, EinwilligungZweck, MeldeStatus, VorfallRisiko } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { requireBestaetigung } from "@/lib/bestaetigung";
import { encrypt } from "@/lib/crypto";
import { datum, ganzzahl, text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { anfrageIp } from "@/lib/anfrage-ip";
import type { FormZustand } from "@/components/formular";
import { feiertagAm } from "@/lib/feiertage";
import { antwortFrist, naechsterWerktag, REGELN, type RegelId } from "@/lib/datenschutz/fristen";
import { ART_TEXT, DATENARTEN, GRUPPEN, IDENT_METHODEN, KANAELE, ZWECK_TEXT, ausBerlinZeit } from "@/lib/datenschutz/texte";
import { kundeDatenschutzLoeschen, kundeVollstaendigLoeschen, kundeLoeschPruefung } from "@/lib/datenschutz/kunde-loeschen";
import { journal } from "@/lib/datenschutz/journal";
import { aufbewahrungLauf, aufbewahrungLesen, aufbewahrungSchreiben } from "@/lib/datenschutz/aufbewahrung";
import { SPERR_OBJEKTE } from "@/lib/datenschutz/sperren";
import { DIENSTE, dienstSetzen, type DienstId } from "@/lib/datenschutz/dienste";

const DS = { kategorie: "datenschutz" as const };
const istFeiertag = (d: Date) => !!feiertagAm(d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }));
const ARTEN = Object.keys(ART_TEXT) as DsArt[];

async function chef() {
  const b = await requireBenutzer(NUR_ADMIN);
  return { b, ip: await anfrageIp() };
}

/** Für Schritte, die sich nicht zurücknehmen lassen oder Daten nach außen geben: nur mit frischer Bestätigung (Code). */
async function chefBestaetigt(weiter: string) {
  const b = await requireBestaetigung(weiter, NUR_ADMIN);
  return { b, ip: await anfrageIp() };
}

// ───────── Betroffenenanfragen ─────────

export async function anfrageAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const art = String(fd.get("art")) as DsArt;
  const name = text(fd, "name");
  const kanal = text(fd, "kanal");
  const eingang = datum(fd, "eingangAm") ?? new Date();
  if (!ARTEN.includes(art)) return { fehler: "Bitte die Art der Anfrage wählen." };
  if (!name) return { fehler: "Bitte den Namen der Person angeben." };
  if (!kanal || !(KANAELE as readonly string[]).includes(kanal)) return { fehler: "Bitte angeben, wie die Anfrage kam." };
  if (eingang.getTime() > Date.now() + 86400_000) return { fehler: "Das Eingangsdatum liegt in der Zukunft." };
  const kundeId = text(fd, "kundeId");
  const k = kundeId ? await db.kunde.findUnique({ where: { id: kundeId }, select: { id: true } }) : null;
  const a = await db.datenschutzAnfrage.create({
    data: {
      art, kanal, eingangAm: eingang,
      fristBis: naechsterWerktag(antwortFrist(eingang), istFeiertag),
      betroffener: encrypt(JSON.stringify({ name, kontakt: text(fd, "kontakt"), angaben: text(fd, "angaben") }))!,
      kundeId: k?.id ?? null,
      angelegtVonId: b.id,
    },
  });
  await protokoll(b.id, `angelegt: ${ART_TEXT[art].kurz}`, "DatenschutzAnfrage", a.id, `Nr. ${a.nummer}`, { ...DS, ip });
  redirect(`/datenschutz/anfragen/${a.id}`);
}

export async function anfrageZuordnen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const nr = ganzzahl(fd, "kundennummer");
  const mitarbeiterId = text(fd, "mitarbeiterId");
  const bewerbungId = text(fd, "bewerbungId");
  const kunde = nr ? await db.kunde.findUnique({ where: { kundennummer: nr }, select: { id: true } }) : null;
  if (nr && !kunde) return { fehler: `Kundennummer ${nr} gibt es nicht.` };
  if (mitarbeiterId && !(await db.mitarbeiter.findUnique({ where: { id: mitarbeiterId }, select: { id: true } }))) return { fehler: "Mitarbeiter nicht gefunden." };
  if (bewerbungId && !(await db.bewerbung.findUnique({ where: { id: bewerbungId }, select: { id: true } }))) return { fehler: "Bewerbung nicht gefunden." };
  await db.datenschutzAnfrage.update({ where: { id }, data: { kundeId: kunde?.id ?? null, mitarbeiterId, bewerbungId, status: "IN_BEARBEITUNG" } });
  await protokoll(b.id, "Person zugeordnet", "DatenschutzAnfrage", id, kunde ? `Kunde` : mitarbeiterId ? "Mitarbeiter" : bewerbungId ? "Bewerbung" : "keine", { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: "Gespeichert." };
}

export async function identitaetPruefen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const ergebnis = fd.get("ergebnis") === "BESTAETIGT" ? "BESTAETIGT" : fd.get("ergebnis") === "ABGELEHNT" ? "ABGELEHNT" : null;
  const methode = text(fd, "methode");
  const zusatz = text(fd, "zusatz");
  if (!ergebnis) return { fehler: "Bitte das Ergebnis wählen." };
  if (!methode || !(IDENT_METHODEN as readonly string[]).includes(methode)) return { fehler: "Bitte angeben, wie die Identität geprüft wurde." };
  const a = await db.datenschutzAnfrage.findUniqueOrThrow({ where: { id } });
  if (ergebnis === "BESTAETIGT" && !a.kundeId && !a.mitarbeiterId && !a.bewerbungId) return { fehler: "Bitte zuerst die Person zuordnen: Die Identität wird gegen die gespeicherten Daten geprüft." };
  await db.datenschutzAnfrage.update({ where: { id }, data: { identitaet: ergebnis, identMethode: zusatz ? `${methode} (${zusatz.slice(0, 200)})` : methode, identAm: new Date(), identVonId: b.id, status: a.status === "OFFEN" ? "IN_BEARBEITUNG" : a.status } });
  await protokoll(b.id, ergebnis === "BESTAETIGT" ? "Identität bestätigt" : "Identität nicht bestätigt", "DatenschutzAnfrage", id, methode, { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: "Gespeichert." };
}

export async function fristVerlaengern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const grund = text(fd, "grund");
  if (!grund || grund.length < 20) return { fehler: "Bitte begründen (Komplexität oder Anzahl der Anfragen, Art. 12 Abs. 3 DSGVO)." };
  const a = await db.datenschutzAnfrage.findUniqueOrThrow({ where: { id } });
  if (a.verlaengertBis) return { fehler: "Die Frist wurde schon verlängert." };
  if (new Date() > a.fristBis) return { fehler: "Die erste Frist ist schon abgelaufen. Verlängern geht nur innerhalb des ersten Monats." };
  await db.datenschutzAnfrage.update({ where: { id }, data: { verlaengertBis: naechsterWerktag(antwortFrist(a.eingangAm, 3), istFeiertag), verlaengerungGrund: encrypt(grund) } });
  await protokoll(b.id, "Frist um 2 Monate verlängert", "DatenschutzAnfrage", id, undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: "Frist verlängert. Bitte die Person jetzt über die Verlängerung und die Gründe informieren." };
}

export async function anfrageNotiz(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  await db.datenschutzAnfrage.update({ where: { id }, data: { notiz: encrypt(text(fd, "notiz")), ergebnis: encrypt(text(fd, "ergebnis")) } });
  await protokoll(b.id, "Notiz geändert", "DatenschutzAnfrage", id, undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: "Gespeichert." };
}

export async function anfrageAbschliessen(id: string, status: DsStatus, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  if (status !== "ERLEDIGT" && status !== "ABGELEHNT") return { fehler: "Ungültig." };
  const antwort = text(fd, "ergebnis");
  if (!antwort) return { fehler: status === "ABGELEHNT" ? "Bitte die Begründung der Ablehnung eintragen (die Person muss sie erfahren, Art. 12 Abs. 4)." : "Bitte kurz eintragen, was getan und geantwortet wurde." };
  await db.datenschutzAnfrage.update({ where: { id }, data: { status, ergebnis: encrypt(antwort), erledigtAm: new Date() } });
  await protokoll(b.id, status === "ERLEDIGT" ? "abgeschlossen" : "abgelehnt", "DatenschutzAnfrage", id, undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: "Abgeschlossen." };
}

/** Setzt die Anfrage im CRM um (Löschen, Einschränken, Widerspruch). Nur mit bestätigter Identität. */
export async function anfrageUmsetzen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chefBestaetigt(`/datenschutz/anfragen/${encodeURIComponent(id)}`);
  const a = await db.datenschutzAnfrage.findUniqueOrThrow({ where: { id } });
  if (a.identitaet !== "BESTAETIGT") return { fehler: "Erst die Identität bestätigen. So kann niemand mit einer gefälschten Anfrage fremde Daten löschen oder abrufen." };
  if (fd.get("bestaetigt") !== "on") return { fehler: "Bitte den Haken setzen: Das lässt sich nicht rückgängig machen." };
  let ergebnis = "";
  if (a.art === "LOESCHUNG" && a.kundeId) {
    const r = await kundeDatenschutzLoeschen(a.kundeId, b.id, "ANFRAGE", a.id);
    if (r.art === "gesperrt") return { fehler: "Für diesen Kunden besteht eine Aufbewahrungs-Sperre (Legal Hold). Erst die Sperre prüfen bzw. aufheben." };
    if (r.art === "nicht-gefunden") return { fehler: "Kunde nicht mehr vorhanden." };
    ergebnis = r.art === "geloescht"
      ? "Alle Daten des Kunden wurden vollständig gelöscht."
      : `Gelöscht: ${r.pruefung.sofort.map((s) => s.was).join(", ") || "nichts weiter"}. Gesperrt (Aufbewahrungspflicht) bis ${r.pruefung.allesAb!.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}: ${r.pruefung.pflichten.map((p) => `${p.was} (${p.grundlage})`).join("; ")}.`;
  } else if (a.art === "LOESCHUNG" && a.bewerbungId) {
    await db.$transaction(async (tx) => {
      await tx.bewerbung.deleteMany({ where: { id: a.bewerbungId! } });
      await tx.einwilligung.updateMany({ where: { bewerbungId: a.bewerbungId!, widerrufenAm: null }, data: { widerrufenAm: new Date() } });
      await journal(tx, "Bewerbung", [a.bewerbungId!], "GELOESCHT", "ANFRAGE", { anfrageId: a.id });
    });
    await protokoll(b.id, "gelöscht (Art. 17 DSGVO)", "Bewerbung", a.bewerbungId, undefined, { ...DS, ip });
    ergebnis = "Die Bewerbung mit Lebenslauf wurde vollständig gelöscht.";
  } else if (a.art === "EINSCHRAENKUNG" && a.kundeId) {
    const grund = text(fd, "grund") ?? "Einschränkung auf Verlangen der betroffenen Person (Art. 18 DSGVO)";
    await db.kunde.update({ where: { id: a.kundeId }, data: { einschraenkungAm: new Date(), einschraenkungGrund: encrypt(grund) } });
    await protokoll(b.id, "Verarbeitung eingeschränkt (Art. 18 DSGVO)", "Kunde", a.kundeId, undefined, { ...DS, ip });
    ergebnis = "Die Daten des Kunden sind gesperrt (eingeschränkt). Vor dem Aufheben der Sperre muss die Person informiert werden (Art. 18 Abs. 3).";
  } else if (a.art === "WIDERSPRUCH" && a.kundeId) {
    await db.kunde.update({ where: { id: a.kundeId }, data: { werbewiderspruchAm: new Date() } });
    await db.einwilligung.updateMany({ where: { kundeId: a.kundeId, zweck: "WARTUNGSERINNERUNG", widerrufenAm: null }, data: { widerrufenAm: new Date() } });
    await protokoll(b.id, "Widerspruch eingetragen (Art. 21 DSGVO)", "Kunde", a.kundeId, undefined, { ...DS, ip });
    ergebnis = "Widerspruch eingetragen: Der Kunde bekommt keine Wartungserinnerungen oder Werbung mehr.";
  } else {
    return { fehler: "Für diese Art von Anfrage gibt es keinen automatischen Schritt. Bitte wie beschrieben von Hand erledigen." };
  }
  await db.datenschutzAnfrage.update({ where: { id }, data: { status: "IN_BEARBEITUNG", ergebnis: encrypt(ergebnis) } });
  await protokoll(b.id, `umgesetzt: ${ART_TEXT[a.art].kurz}`, "DatenschutzAnfrage", id, undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/anfragen/${id}`);
  return { ok: ergebnis + " Bitte der Person antworten und die Anfrage dann abschließen." };
}

// ───────── Kunde: Sperre/Widerspruch direkt ─────────

export async function einschraenkungAufheben(kundeId: string) {
  const { b, ip } = await chef();
  const p = await kundeLoeschPruefung(kundeId);
  await db.kunde.update({ where: { id: kundeId }, data: { einschraenkungAm: null, einschraenkungGrund: null } });
  await protokoll(b.id, "Einschränkung aufgehoben", "Kunde", kundeId, p.pflichten.length ? "trotz bestehender Aufbewahrungspflicht" : undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/person`);
}

export async function widerspruchSetzen(kundeId: string, an: boolean) {
  const { b, ip } = await chef();
  await db.kunde.update({ where: { id: kundeId }, data: { werbewiderspruchAm: an ? new Date() : null } });
  await protokoll(b.id, an ? "Widerspruch gegen Erinnerungen eingetragen" : "Widerspruch zurückgenommen", "Kunde", kundeId, undefined, { ...DS, ip });
  revalidatePath(`/datenschutz/person`);
}

/** Endgültig löschen, wenn alle Aufbewahrungspflichten vorbei sind (Kunden mit abgelaufener Sperre). */
export async function kundeEndgueltigLoeschen(kundeId: string) {
  const { b, ip } = await chefBestaetigt(`/datenschutz/person?kunde=${encodeURIComponent(kundeId)}`);
  const p = await kundeLoeschPruefung(kundeId);
  if (!p.gefunden) redirect("/datenschutz/loeschfristen");
  if (p.pflichten.length || p.gesperrt) redirect(`/datenschutz/person?kunde=${kundeId}&hinweis=pflicht`);
  await kundeVollstaendigLoeschen(kundeId, "FRIST");
  await protokoll(b.id, "endgültig gelöscht (Aufbewahrungsfrist abgelaufen)", "Kunde", kundeId, `Kd-Nr. ${p.kundennummer}`, { ...DS, ip });
  redirect("/datenschutz/loeschfristen?geloescht=1");
}

// ───────── Einwilligungen ─────────

export async function einwilligungAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const zweck = String(fd.get("zweck")) as EinwilligungZweck;
  if (!(zweck in ZWECK_TEXT)) return { fehler: "Bitte den Zweck wählen." };
  const zweckText = text(fd, "zweckText");
  if (zweck === "SONSTIGES" && (!zweckText || zweckText.length < 10)) return { fehler: "Bitte den Zweck genau beschreiben (keine Pauschal-Einwilligung)." };
  const textVersion = text(fd, "textVersion");
  const kanal = text(fd, "kanal");
  const erteiltAm = datum(fd, "erteiltAm");
  if (!textVersion || !kanal || !erteiltAm) return { fehler: "Bitte Datum, Weg und Version des Einwilligungstextes angeben (Nachweispflicht, Art. 7 Abs. 1)." };
  const kundeId = text(fd, "kundeId"), mitarbeiterId = text(fd, "mitarbeiterId"), bewerbungId = text(fd, "bewerbungId");
  if (!kundeId && !mitarbeiterId && !bewerbungId) return { fehler: "Keine Person zugeordnet." };
  const e = await db.einwilligung.create({ data: { zweck, zweckText, textVersion, kanal, erteiltAm, nachweis: encrypt(text(fd, "nachweis")), kundeId, mitarbeiterId, bewerbungId, erfasstVonId: b.id } });
  await protokoll(b.id, `Einwilligung erfasst: ${ZWECK_TEXT[zweck]}`, "Einwilligung", e.id, undefined, { ...DS, ip });
  revalidatePath("/datenschutz/person");
  return { ok: "Einwilligung gespeichert." };
}

export async function einwilligungWiderrufen(id: string) {
  const { b, ip } = await chef();
  const e = await db.einwilligung.update({ where: { id }, data: { widerrufenAm: new Date() } });
  await protokoll(b.id, `Einwilligung widerrufen: ${ZWECK_TEXT[e.zweck]}`, "Einwilligung", id, undefined, { ...DS, ip });
  revalidatePath("/datenschutz/person");
}

// ───────── Lösch-Automatik und Sperren ─────────

export async function aufbewahrungEinstellen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const modus = fd.get("modus") === "automatisch" ? "automatisch" : "vorschau";
  // "automatisch" löscht endgültig: nur mit frischer Bestätigung. Zurück auf Vorschau geht immer.
  if (modus === "automatisch") await chefBestaetigt("/datenschutz/loeschfristen");
  const aus: RegelId[] = [], an: RegelId[] = [];
  for (const r of REGELN) {
    const ein = fd.get(`regel-${r.id}`) === "on";
    if (r.standardAus && ein) an.push(r.id);
    if (!r.standardAus && !ein) aus.push(r.id);
  }
  const vorher = await aufbewahrungLesen();
  await aufbewahrungSchreiben({ modus, aus, an });
  await protokoll(b.id, `Lösch-Automatik: ${modus === "automatisch" ? "automatisch" : "nur Vorschau"}`, "Datenschutz", "aufbewahrung", `${REGELN.length - aus.length - REGELN.filter((r) => r.standardAus).length + an.length} von ${REGELN.length} Regeln aktiv${vorher.modus !== modus ? ", Modus geändert" : ""}`, { ...DS, ip });
  revalidatePath("/datenschutz/loeschfristen");
  return { ok: modus === "automatisch" ? "Gespeichert. Die Lösch-Automatik löscht ab jetzt jede Nacht vor dem Backup." : "Gespeichert. Es wird nur angezeigt, was fällig wäre." };
}

export async function aufbewahrungJetzt(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b } = await chefBestaetigt("/datenschutz/loeschfristen");
  void fd;
  const e = await aufbewahrungLesen();
  if (e.modus !== "automatisch") return { fehler: "Die Lösch-Automatik steht auf „nur Vorschau“. Erst oben auf „automatisch“ stellen." };
  const r = await aufbewahrungLauf({ ausfuehren: true, benutzerId: b.id, speichern: true });
  revalidatePath("/datenschutz/loeschfristen");
  return { ok: `Fertig: ${r.summe} Einträge gelöscht bzw. geleert.` };
}

export async function sperreAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const objekt = text(fd, "objekt");
  const grund = text(fd, "grund");
  if (!objekt || !(SPERR_OBJEKTE as readonly string[]).includes(objekt)) return { fehler: "Bitte wählen, was gesperrt wird." };
  if (!grund || grund.length < 10) return { fehler: "Bitte den Grund angeben (z. B. Rechtsstreit, Anfrage einer Behörde, Datenpanne)." };
  let objektId = text(fd, "objektId");
  if (objekt === "Kunde" && objektId && /^\d+$/.test(objektId)) objektId = (await db.kunde.findUnique({ where: { kundennummer: Number(objektId) }, select: { id: true } }))?.id ?? null;
  const s = await db.sperre.create({ data: { objekt, objektId, grund: encrypt(grund)!, bis: datum(fd, "bis"), angelegtVonId: b.id } });
  await protokoll(b.id, `Aufbewahrungs-Sperre angelegt: ${objekt}`, "Sperre", s.id, objektId ? "einzelner Datensatz" : "ganze Kategorie", { ...DS, ip });
  revalidatePath("/datenschutz/loeschfristen");
  return { ok: "Sperre angelegt. Die Lösch-Automatik lässt diese Daten in Ruhe, bis die Sperre aufgehoben wird." };
}

export async function sperreAufheben(id: string) {
  const { b, ip } = await chefBestaetigt("/datenschutz/loeschfristen");
  await db.sperre.update({ where: { id }, data: { aufgehobenAm: new Date(), aufgehobenVonId: b.id } });
  await protokoll(b.id, "Aufbewahrungs-Sperre aufgehoben", "Sperre", id, undefined, { ...DS, ip });
  revalidatePath("/datenschutz/loeschfristen");
}

// ───────── Datenpannen ─────────

function vorfallDaten(fd: FormData) {
  const risiko = String(fd.get("risiko")) as VorfallRisiko;
  const melde = (n: string) => (["OFFEN", "NICHT_ERFORDERLICH", "ERLEDIGT"].includes(String(fd.get(n))) ? String(fd.get(n)) : "OFFEN") as MeldeStatus;
  return {
    titel: text(fd, "titel")?.slice(0, 160) ?? "",
    bekanntAm: ausBerlinZeit(text(fd, "bekanntAm")),
    geschehenAm: ausBerlinZeit(text(fd, "geschehenAm")),
    beschreibung: encrypt(text(fd, "beschreibung")),
    datenarten: fd.getAll("datenarten").map(String).filter((x) => DATENARTEN.some((d) => d.id === x)),
    betroffeneGruppen: fd.getAll("gruppen").map(String).filter((x) => (GRUPPEN as readonly string[]).includes(x)),
    betroffeneAnzahl: ganzzahl(fd, "anzahl"),
    risiko: (["UNKLAR", "KEIN_RISIKO", "RISIKO", "HOHES_RISIKO"].includes(risiko) ? risiko : "UNKLAR") as VorfallRisiko,
    risikoBegruendung: encrypt(text(fd, "risikoBegruendung")),
    folgen: encrypt(text(fd, "folgen")),
    massnahmen: encrypt(text(fd, "massnahmen")),
    meldungBehoerde: melde("meldungBehoerde"),
    gemeldetAm: ausBerlinZeit(text(fd, "gemeldetAm")),
    aktenzeichen: text(fd, "aktenzeichen")?.slice(0, 80) ?? null,
    verspaetungGrund: encrypt(text(fd, "verspaetungGrund")),
    benachrichtigung: melde("benachrichtigung"),
    benachrichtigtAm: ausBerlinZeit(text(fd, "benachrichtigtAm")),
  };
}

export async function vorfallAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const d = vorfallDaten(fd);
  if (!d.titel) return { fehler: "Bitte kurz beschreiben, was passiert ist (ohne Namen von Betroffenen)." };
  if (!d.bekanntAm) return { fehler: "Bitte angeben, wann die Panne bekannt wurde: ab da laufen die 72 Stunden." };
  if (d.bekanntAm.getTime() > Date.now() + 5 * 60_000) return { fehler: "Der Zeitpunkt liegt in der Zukunft." };
  const v = await db.vorfall.create({ data: { ...d, bekanntAm: d.bekanntAm, angelegtVonId: b.id } });
  await protokoll(b.id, "Datenpanne erfasst", "Vorfall", v.id, `Nr. ${v.nummer}`, { kategorie: "sicherheit", ip });
  redirect(`/datenschutz/vorfaelle/${v.id}`);
}

export async function vorfallSpeichern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const d = vorfallDaten(fd);
  if (!d.titel || !d.bekanntAm) return { fehler: "Titel und Zeitpunkt der Kenntnis sind Pflicht." };
  if (d.meldungBehoerde === "ERLEDIGT" && !d.gemeldetAm) return { fehler: "Bitte angeben, wann gemeldet wurde." };
  if (d.meldungBehoerde === "NICHT_ERFORDERLICH" && !text(fd, "risikoBegruendung")) return { fehler: "Bitte begründen, warum keine Meldung nötig ist (Dokumentationspflicht, Art. 33 Abs. 5)." };
  if (d.benachrichtigung === "ERLEDIGT" && !d.benachrichtigtAm) return { fehler: "Bitte angeben, wann die Betroffenen benachrichtigt wurden." };
  await db.vorfall.update({ where: { id }, data: { ...d, bekanntAm: d.bekanntAm } });
  await protokoll(b.id, "Datenpanne aktualisiert", "Vorfall", id, undefined, { kategorie: "sicherheit", ip });
  revalidatePath(`/datenschutz/vorfaelle/${id}`);
  return { ok: "Gespeichert." };
}

export async function vorfallAbschliessen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  void fd;
  const v = await db.vorfall.findUniqueOrThrow({ where: { id } });
  if (v.risiko === "UNKLAR") return { fehler: "Bitte zuerst das Risiko bewerten." };
  if (v.meldungBehoerde === "OFFEN") return { fehler: "Bitte zuerst entscheiden: Meldung an die Behörde erledigt oder nicht erforderlich (mit Begründung)." };
  if (v.risiko === "HOHES_RISIKO" && v.benachrichtigung === "OFFEN") return { fehler: "Bei hohem Risiko müssen die Betroffenen benachrichtigt werden (Art. 34), oder es muss begründet werden, warum nicht." };
  if (!v.massnahmen) return { fehler: "Bitte die ergriffenen Maßnahmen eintragen." };
  await db.vorfall.update({ where: { id }, data: { status: "ABGESCHLOSSEN", abgeschlossenAm: new Date() } });
  await protokoll(b.id, "Datenpanne abgeschlossen", "Vorfall", id, undefined, { kategorie: "sicherheit", ip });
  revalidatePath(`/datenschutz/vorfaelle/${id}`);
  return { ok: "Abgeschlossen." };
}

// ───────── Externe Dienste ─────────

export async function dienstFreigabeSetzen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const { b, ip } = await chef();
  const frei = fd.get("freigegeben") === "on";
  // Freigeben schickt künftig Daten an einen fremden Dienst: nur mit frischer Bestätigung. Sperren geht immer.
  if (frei) await chefBestaetigt("/datenschutz/dienste");
  const d = DIENSTE.find((x) => x.id === id);
  if (!d) return { fehler: "Unbekannter Dienst." };
  const geprueft = datum(fd, "vertragGeprueftAm");
  if (frei && (!geprueft || fd.get("vertrag") !== "on")) return { fehler: "Freigabe nur mit geprüftem Vertrag (Auftragsverarbeitung) und Datum der Prüfung." };
  if (frei && d.land.includes("USA") && fd.get("transfer") !== "on") return { fehler: "Dieser Dienst verarbeitet Daten in den USA: bitte die Transfergrundlage bestätigen." };
  await dienstSetzen(id as DienstId, { freigegeben: frei, vertragGeprueftAm: geprueft?.toISOString().slice(0, 10), von: b.name, am: new Date().toISOString(), notiz: text(fd, "notiz")?.slice(0, 300) ?? undefined });
  await protokoll(b.id, frei ? `Dienst freigegeben: ${d.name}` : `Dienst gesperrt: ${d.name}`, "Datenschutz", `dienst:${id}`, undefined, { ...DS, ip });
  revalidatePath("/datenschutz/dienste");
  return { ok: frei ? `${d.name} ist freigegeben.` : `${d.name} ist gesperrt: Das CRM schickt keine Daten mehr dorthin.` };
}
