"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { encrypt, decrypt } from "@/lib/crypto";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { mailsAbrufen, anhangAlsAusgabe, kundeFinden, nachrichtAblegen } from "@/lib/eingang";
import { mailSenden, outlookAktiv } from "@/lib/graph";
import type { FormZustand } from "@/components/formular";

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
  revalidatePath("/posteingang");
}

export async function eingangKunde(id: string, fd: FormData) {
  await requireBenutzer(DARF_BEARBEITEN);
  await db.posteingang.update({ where: { id }, data: { kundeId: text(fd, "kundeId") } });
  revalidatePath(`/posteingang/${id}`);
}

export async function eingangZuProjekt(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const p = await db.posteingang.findUnique({ where: { id } });
  if (!p?.kundeId) redirect(`/posteingang/${id}?fehler=kunde`);
  const titel = (p.betreff || decrypt(p.zusammenfassung) || "Anfrage").slice(0, 100);
  const pr = await db.projekt.create({ data: { titel, kundeId: p.kundeId, status: "ANFRAGE", beschreibung: encrypt([decrypt(p.zusammenfassung), "", `Von: ${p.von}`, decrypt(p.text)].filter((x) => x !== null).join("\n").slice(0, 8000)) } });
  await db.posteingang.update({ where: { id }, data: { status: "ERLEDIGT" } });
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
  await db.anruf.create({ data: { nummer, name, kundeId, notiz: encrypt(notiz), richtung: fd.get("richtung") === "AUS" ? "AUS" : "EIN", rueckruf: fd.get("rueckruf") === "on", benutzerId: b.id } });
  revalidatePath("/anrufe");
  revalidatePath("/");
  return { ok: "Gespeichert." };
}

export async function anrufErledigt(id: string) {
  await requireBenutzer();
  await db.anruf.update({ where: { id }, data: { erledigt: true } });
  revalidatePath("/anrufe");
  revalidatePath("/");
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
