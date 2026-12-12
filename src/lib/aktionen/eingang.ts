"use server";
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
import type { AnrufStatus } from "@prisma/client";
import { kontaktLesen } from "@/lib/anrufe";

// ───────── Posteingang ─────────

export async function postAbrufen(_: FormZustand): Promise<FormZustand> {
  await requireBenutzer(DARF_BEARBEITEN);
  try {
    const r = await mailsAbrufen();
    revalidatePath("/posteingang");
    return { ok: r.neu ? `${r.neu} neue Nachricht(en)${r.ausgaben ? `, ${r.ausgaben} Rechnung(en) als Ausgabe erfasst` : ""}.` : "Keine neuen E-Mails." };
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : "Abruf fehlgeschlagen." };
  }
}

export async function eingangStatus(id: string, erledigt: boolean) {
  await requireBenutzer(DARF_BEARBEITEN);
  await db.posteingang.update({ where: { id }, data: { status: erledigt ? "ERLEDIGT" : "NEU" } });
  if (erledigt) await beantwortet(id);
  revalidatePath("/posteingang");
}

export async function eingangKunde(id: string, fd: FormData) {
  await requireBenutzer(DARF_BEARBEITEN);
  await db.posteingang.update({ where: { id }, data: { kundeId: text(fd, "kundeId") } });
  revalidatePath(`/posteingang/${id}`);
}

/** Lead von der Webseite als neuen Kunden übernehmen. */
export async function leadAlsKunde(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  const l = leadLesen(p?.lead ?? null);
  if (!p || !l || p.kundeId) redirect(`/posteingang/${id}`);
  const k = await kundeAusKontakt({ ...l, notiz: `Über Webseite (${l.anliegen ?? "Anfrage"}) am ${p.empfangenAm.toLocaleDateString("de-DE")}` }, true);
  await db.posteingang.update({ where: { id }, data: { kundeId: k.id } });
  await protokoll(b.id, "angelegt (Webseiten-Lead)", "Kunde", k.id, `Kd-Nr. ${k.kundennummer}`);
  revalidatePath(`/posteingang/${id}`);
  redirect(`/posteingang/${id}?kunde=neu`);
}

export async function eingangZuProjekt(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  if (!p?.kundeId) redirect(`/posteingang/${id}?fehler=kunde`);
  const titel = (p.betreff || decrypt(p.zusammenfassung) || "Anfrage").slice(0, 100);
  const pr = await db.projekt.create({ data: { titel, kundeId: p.kundeId, status: "ANFRAGE", beschreibung: encrypt([decrypt(p.zusammenfassung), "", `Von: ${p.von}`, decrypt(p.text)].filter((x) => x !== null).join("\n").slice(0, 8000)) } });
  await db.posteingang.update({ where: { id }, data: { status: "ERLEDIGT" } });
  await beantwortet(id);
  await protokoll(b.id, "angelegt (aus Posteingang)", "Projekt", pr.id);
  redirect(`/projekte/${pr.id}`);
}

export async function eingangAlsAusgabe(id: string, index: number) {
  await requireBenutzer(DARF_BEARBEITEN);
  const aid = await anhangAlsAusgabe(id, index);
  if (!aid) redirect(`/posteingang/${id}?fehler=anhang`);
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
  await db.posteingang.update({ where: { id }, data: { status: "ERLEDIGT" } });
  await beantwortet(id);
  await protokoll(b.id, "E-Mail beantwortet", "Posteingang", id);
  revalidatePath(`/posteingang/${id}`);
  return { ok: `Antwort an ${adresse} gesendet.` };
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
  if (a.projektId) redirect(`/projekte/${a.projektId}`);
  const titel = (decrypt(a.anliegen) ?? decrypt(a.zusammenfassung) ?? "Telefonanfrage").slice(0, 100);
  const pr = await db.projekt.create({ data: { titel, kundeId: a.kundeId, status: "ANFRAGE", beschreibung: encrypt([decrypt(a.zusammenfassung), decrypt(a.notiz), `Anruf von ${[a.name, a.nummer].filter(Boolean).join(" ")} am ${a.zeit.toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}`].filter(Boolean).join("\n\n")) } });
  await db.anruf.update({ where: { id }, data: { projektId: pr.id, status: a.status === "NEU" ? "IN_ARBEIT" : a.status, erledigtAm: a.erledigtAm ?? new Date() } });
  await protokoll(b.id, "angelegt (aus Anruf)", "Projekt", pr.id);
  redirect(`/projekte/${pr.id}`);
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
  redirect(ziel ? `/posteingang/${ziel.id}` : "/posteingang");
}

/** Erste Reaktion merken (für die 24-Stunden-Antwortzeit). Wird beim Wiederöffnen nicht zurückgesetzt. */
async function beantwortet(id: string) {
  await db.posteingang.updateMany({ where: { id, beantwortetAm: null }, data: { beantwortetAm: new Date() } });
}
