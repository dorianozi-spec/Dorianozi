"use server";
import { idAusAbsender, threemaSenden } from "@/lib/threema";
import { MAX_TEXT } from "@/lib/threema-krypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { encrypt, decrypt } from "@/lib/crypto";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { mailsAbrufen, anhangAlsAusgabe, kundeFinden, nachrichtAblegen, leadLesen, kundeAusKontakt } from "@/lib/eingang";
import { mailSenden, outlookAktiv } from "@/lib/graph";
import type { FormZustand } from "@/components/formular";
import type { AnfrageStatus, AnrufStatus } from "@prisma/client";
import { ANFRAGE_STATUS, STATUS_TEXT, altStatus, darfWechseln } from "@/lib/anfragen";
import { anfragenNachAuftrag } from "@/lib/anfragen-sync";
import { kontaktLesen } from "@/lib/anrufe";

// ───────── Posteingang ─────────

export async function postAbrufen(_: FormZustand): Promise<FormZustand> {
  await requireBenutzer(DARF_BEARBEITEN);
  try {
    const r = await mailsAbrufen();
    revalidatePath("/anfragen");
    return { ok: r.neu ? `${r.neu} neue Nachricht(en)${r.ausgaben ? `, ${r.ausgaben} Rechnung(en) als Ausgabe erfasst` : ""}.` : "Keine neuen E-Mails." };
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : "Abruf fehlgeschlagen." };
  }
}

export async function eingangStatus(id: string, erledigt: boolean) {
  await statusWechseln(id, erledigt ? "ABGESCHLOSSEN" : "IN_BEARBEITUNG");
}

// ───────── Anfragen: Bearbeitungsablauf (CRM 2.0) ─────────

/** Status wechseln – nur erlaubte Übergänge, mit Eintrag im Änderungsprotokoll (wer, wann, von → nach). */
async function statusWechseln(id: string, nach: AnfrageStatus, opt: { automatisch?: boolean } = {}) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id }, select: { bearbeitung: true, bearbeiterId: true } });
  if (!p || p.bearbeitung === nach) return;
  if (!darfWechseln(p.bearbeitung, nach)) return;
  await db.posteingang.update({
    where: { id },
    data: { bearbeitung: nach, status: altStatus(nach), ...(!p.bearbeiterId && nach !== "NEU" ? { bearbeiterId: b.id } : {}) },
  });
  if (nach !== "NEU") await beantwortet(id);
  await protokoll(b.id, opt.automatisch ? "Status geändert (automatisch)" : "Status geändert", "Anfrage", id, `${STATUS_TEXT[p.bearbeitung]} → ${STATUS_TEXT[nach]}`);
  revalidatePath(`/anfragen/${id}`);
  revalidatePath("/anfragen");
}

export async function anfrageStatusSetzen(id: string, fd: FormData) {
  await requireBenutzer(DARF_BEARBEITEN); // Rechte zuerst prüfen, erst dann Eingaben lesen
  const nach = String(fd?.get("nach") ?? "") as AnfrageStatus;
  if (!ANFRAGE_STATUS.some((s) => s.wert === nach)) return;
  await statusWechseln(id, nach);
}

export async function anfrageUebernehmen(id: string) {
  await statusWechseln(id, "IN_BEARBEITUNG");
}

/** Wer neu ist und einen Kunden bekommt, ist ab jetzt "In Bearbeitung". */
async function inBearbeitungWennNeu(id: string) {
  const p = await db.posteingang.findUnique({ where: { id }, select: { bearbeitung: true } });
  if (p?.bearbeitung === "NEU") await statusWechseln(id, "IN_BEARBEITUNG", { automatisch: true });
}

export async function eingangKunde(id: string, fd: FormData) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const kundeId = text(fd, "kundeId");
  if (kundeId && !(await db.kunde.findUnique({ where: { id: kundeId }, select: { id: true } }))) return;
  await db.posteingang.update({ where: { id }, data: { kundeId } });
  await protokoll(b.id, kundeId ? "Kunde zugeordnet" : "Kunde entfernt", "Anfrage", id, kundeId ?? undefined);
  if (kundeId) await inBearbeitungWennNeu(id);
  revalidatePath(`/anfragen/${id}`);
}

/** Vorgeschlagenen vorhandenen Kunden zuordnen (aus der Dublettenprüfung). */
export async function anfrageKundeZuordnen(id: string, kundeId: string) {
  const fd = new FormData();
  fd.set("kundeId", kundeId);
  await eingangKunde(id, fd);
}

/** Lead von der Webseite als neuen Kunden übernehmen (nachdem mögliche Dubletten angezeigt wurden). */
export async function leadAlsKunde(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  const l = leadLesen(p?.lead ?? null);
  if (!p || !l || p.kundeId) redirect(`/anfragen/${id}`);
  const k = await kundeAusKontakt({ ...l, notiz: `Über Webseite (${l.anliegen ?? "Anfrage"}) am ${p.empfangenAm.toLocaleDateString("de-DE")}` }, true);
  await db.posteingang.update({ where: { id }, data: { kundeId: k.id } });
  await protokoll(b.id, "angelegt (Webseiten-Lead)", "Kunde", k.id, `Kd-Nr. ${k.kundennummer}`);
  await protokoll(b.id, "Kunde angelegt und zugeordnet", "Anfrage", id, `Kd-Nr. ${k.kundennummer}`);
  await inBearbeitungWennNeu(id);
  revalidatePath(`/anfragen/${id}`);
  redirect(`/anfragen/${id}?kunde=neu`);
}

/** Auftrag (Projektmappe) zur Anfrage holen oder anlegen. Übernimmt Text und Einsatzort – nichts doppelt eintippen. */
async function auftragZurAnfrage(id: string, status: "ANFRAGE" | "AUFTRAG", benutzerId: string) {
  const p = await db.posteingang.findUnique({ where: { id } });
  if (!p?.kundeId) redirect(`/anfragen/${id}?fehler=kunde`);
  if (p.projektId) {
    const vorhanden = await db.projekt.findUnique({ where: { id: p.projektId } });
    if (vorhanden) return vorhanden;
  }
  const standort = await db.standort.findFirst({ where: { kundeId: p.kundeId }, orderBy: { erstelltAm: "desc" } });
  const titel = (p.betreff?.replace(/^Webseiten-Anfrage:?\s*/, "") || decrypt(p.zusammenfassung) || "Anfrage").slice(0, 100);
  const pr = await db.projekt.create({
    data: {
      titel, kundeId: p.kundeId, standortId: standort?.id ?? null, status,
      beschreibung: encrypt([decrypt(p.zusammenfassung), "", `Von: ${p.von}`, decrypt(p.text)].filter((x) => x !== null).join("\n").slice(0, 8000)),
    },
  });
  await db.posteingang.update({ where: { id }, data: { projektId: pr.id } });
  await protokoll(benutzerId, "angelegt (aus Anfrage)", "Projekt", pr.id);
  await protokoll(benutzerId, "Auftrag verknüpft", "Anfrage", id, `#${pr.nummer}`);
  return pr;
}

/** Anfrage → Angebot: Auftragsmappe anlegen und direkt das Angebot dazu öffnen. Status folgt beim Speichern des Angebots. */
export async function anfrageZuAngebot(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const pr = await auftragZurAnfrage(id, "ANFRAGE", b.id);
  await inBearbeitungWennNeu(id);
  redirect(`/belege/neu?art=ANGEBOT&projekt=${pr.id}`);
}

/** Anfrage → Auftrag: Kunde hat direkt beauftragt (z. B. Störung). */
export async function anfrageZuAuftrag(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const pr = await auftragZurAnfrage(id, "AUFTRAG", b.id);
  if (pr.status === "ANFRAGE" || pr.status === "ANGEBOT") {
    await db.projekt.update({ where: { id: pr.id }, data: { status: "AUFTRAG" } });
    await protokoll(b.id, "Status geändert", "Projekt", pr.id, "AUFTRAG");
  }
  await anfragenNachAuftrag(pr.id, "AUFTRAG", b.id);
  redirect(`/auftraege/${pr.id}`);
}

/** Früherer Knopf "Projekt / Anfrage anlegen" bleibt als Auftrag im Status "Anfrage" erhalten. */
export async function eingangZuProjekt(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const pr = await auftragZurAnfrage(id, "ANFRAGE", b.id);
  await inBearbeitungWennNeu(id);
  redirect(`/auftraege/${pr.id}`);
}

export async function eingangAlsAusgabe(id: string, index: number) {
  await requireBenutzer(DARF_BEARBEITEN);
  const aid = await anhangAlsAusgabe(id, index);
  if (!aid) redirect(`/anfragen/${id}?fehler=anhang`);
  redirect(`/finanzen/ausgaben/${aid}?neu=1`);
}

export async function eingangAntworten(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  const antwort = text(fd, "antwort");
  const adresse = p?.von.match(/<([^>]+)>/)?.[1] ?? (p?.von.includes("@") ? p.von : null);
  if (!p || !antwort || !adresse) return { fehler: "Keine Antwort oder keine E-Mail-Adresse." };
  if (!outlookAktiv()) return { fehler: "Outlook ist noch nicht eingerichtet." };
  try {
    await mailSenden(adresse, `AW: ${p.betreff ?? ""}`.trim(), antwort);
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : "Senden fehlgeschlagen." };
  }
  await protokoll(b.id, "E-Mail beantwortet", "Anfrage", id, adresse);
  await inBearbeitungWennNeu(id);
  await beantwortet(id);
  revalidatePath(`/anfragen/${id}`);
  return { ok: `Antwort an ${adresse} gesendet.` };
}

export async function threemaAntworten(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  const antwort = text(fd, "antwort");
  const an = p?.quelle === "THREEMA" ? idAusAbsender(p.von) : null;
  if (!p || !antwort || !an) return { fehler: "Keine Antwort oder keine Threema-ID." };
  if (antwort.length > MAX_TEXT) return { fehler: `Die Antwort ist zu lang (höchstens ${MAX_TEXT} Zeichen).` };
  try {
    await threemaSenden(an, antwort);
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : "Senden fehlgeschlagen." };
  }
  await protokoll(b.id, "Threema beantwortet", "Anfrage", id, an);
  await inBearbeitungWennNeu(id);
  await beantwortet(id);
  revalidatePath(`/anfragen/${id}`);
  return { ok: `Antwort an Threema-ID ${an} gesendet (Ende-zu-Ende verschlüsselt).` };
}

// ───────── Anrufe / Telefonnotizen ─────────

export async function anrufSpeichern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const nummer = text(fd, "nummer");
  const name = text(fd, "name");
  const notiz = text(fd, "notiz");
  if (!nummer && !name && !notiz) return { fehler: "Bitte mindestens Name, Nummer oder Notiz eingeben." };
  const kundeId = text(fd, "kundeId") ?? (nummer ? await kundeFinden(nummer) : null);
  const anliegen = text(fd, "anliegen") ?? notiz?.split(/[.\n]/)[0].slice(0, 120) ?? null;
  await db.anruf.create({ data: { nummer, name, kundeId, notiz: encrypt(notiz), anliegen: encrypt(anliegen), dringend: fd.get("dringend") === "on", richtung: fd.get("richtung") === "AUS" ? "AUS" : "EIN", rueckruf: fd.get("rueckruf") === "on", benutzerId: b.id } });
  revalidatePath("/anrufe");
  revalidatePath("/");
  return { ok: "Gespeichert." };
}

export async function anrufStatus(id: string, status: AnrufStatus) {
  const b = await requireBenutzer();
  // Monteure: nur eigene oder ihnen zugeteilte Anrufe (wie in der Liste)
  if (b.rolle === "MONTEUR" && !(await db.anruf.count({ where: { id, OR: [{ benutzerId: b.id }, { bearbeiterId: b.id }] } }))) return;
  await db.anruf.update({ where: { id }, data: { status, erledigt: status === "ERLEDIGT", ...(status === "IN_ARBEIT" ? { bearbeiterId: b.id } : {}) } });
  if (status !== "NEU") await db.anruf.updateMany({ where: { id, erledigtAm: null }, data: { erledigtAm: new Date() } });
  revalidatePath("/anrufe");
  revalidatePath("/");
}

/** Anrufer als neuen Kunden anlegen (mit Daten, die der KI-Telefonagent erfragt hat). */
export async function anrufAlsKunde(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a || a.kundeId) return;
  const kt = kontaktLesen(a.kontakt) ?? {};
  const teile = (a.name ?? "").replace(/\(.*\)/, "").trim().split(/\s+/).filter(Boolean);
  const k = await kundeAusKontakt({ ...kt, vorname: teile.length > 1 ? teile.slice(0, -1).join(" ").replace(/^(Herr|Frau)\s*/, "") || undefined : undefined, nachname: teile.at(-1), telefon: a.nummer ?? undefined, notiz: `Über Telefon am ${a.zeit.toLocaleDateString("de-DE")}` });
  await db.anruf.update({ where: { id }, data: { kundeId: k.id, status: a.status === "NEU" ? "IN_ARBEIT" : a.status, bearbeiterId: a.bearbeiterId ?? b.id, erledigtAm: a.erledigtAm ?? new Date() } });
  await protokoll(b.id, "angelegt (aus Anruf)", "Kunde", k.id, `Kd-Nr. ${k.kundennummer}`);
  revalidatePath("/anrufe");
}

export async function anrufZuProjekt(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a?.kundeId) return;
  if (a.projektId) redirect(`/auftraege/${a.projektId}`);
  const titel = (decrypt(a.anliegen) ?? decrypt(a.zusammenfassung) ?? "Telefonanfrage").slice(0, 100);
  const pr = await db.projekt.create({ data: { titel, kundeId: a.kundeId, status: "ANFRAGE", beschreibung: encrypt([decrypt(a.zusammenfassung), decrypt(a.notiz), `Anruf von ${[a.name, a.nummer].filter(Boolean).join(" ")} am ${a.zeit.toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}`].filter(Boolean).join("\n\n")) } });
  await db.anruf.update({ where: { id }, data: { projektId: pr.id, status: a.status === "NEU" ? "IN_ARBEIT" : a.status, erledigtAm: a.erledigtAm ?? new Date() } });
  await protokoll(b.id, "angelegt (aus Anruf)", "Projekt", pr.id);
  redirect(`/auftraege/${pr.id}`);
}

export async function anrufLoeschen(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  await db.anruf.delete({ where: { id } });
  revalidatePath("/anrufe");
}

/** Telefonnotiz auch in den Posteingang legen (z. B. für Angebot / Projekt). */
export async function anrufInPosteingang(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.anruf.findUnique({ where: { id } });
  if (!a) return;
  const p = await nachrichtAblegen({ quelle: "TELEFON", externeId: `anruf:${a.id}`, von: [a.name, a.nummer].filter(Boolean).join(" ") || "Anrufer", kontakt: a.nummer ?? undefined, betreff: `Anruf: ${(decrypt(a.zusammenfassung) ?? decrypt(a.notiz) ?? "Telefonnotiz").split(/[.\n]/)[0].slice(0, 80)}`, text: [decrypt(a.zusammenfassung), decrypt(a.notiz), decrypt(a.transkript)].filter(Boolean).join("\n\n") || "(ohne Text)" });
  if (p && a.kundeId && !p.kundeId) await db.posteingang.update({ where: { id: p.id }, data: { kundeId: a.kundeId } });
  const ziel = p ?? (await db.posteingang.findUnique({ where: { externeId: `anruf:${a.id}` } }));
  redirect(ziel ? `/anfragen/${ziel.id}` : "/anfragen");
}

/** Erste Reaktion merken (für die 24-Stunden-Antwortzeit). Wird beim Wiederöffnen nicht zurückgesetzt. */
async function beantwortet(id: string) {
  await db.posteingang.updateMany({ where: { id, beantwortetAm: null }, data: { beantwortetAm: new Date() } });
}
