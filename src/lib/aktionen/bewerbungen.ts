"use server";
// Bewerbungen bearbeiten – nur für den Chef (ADMIN).
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { BewerbungStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt, encrypt } from "@/lib/crypto";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { loeschDatum } from "@/lib/bewerbung-pruefen";
import type { FormZustand } from "@/components/formular";

const STATUS: BewerbungStatus[] = ["NEU", "KONTAKTIERT", "GESPRAECH", "ZUSAGE", "ABSAGE"];

export async function bewerbungStatus(id: string, status: BewerbungStatus) {
  const b = await requireBenutzer(NUR_ADMIN);
  if (!STATUS.includes(status)) return;
  const alt = await db.bewerbung.findUnique({ where: { id }, select: { beantwortetAm: true } });
  if (!alt) return;
  await db.bewerbung.update({
    where: { id },
    data: {
      status,
      // erste Rückmeldung zählt für das 24-Stunden-Ziel
      beantwortetAm: alt.beantwortetAm ?? (status !== "NEU" ? new Date() : null),
      // Absage → nach 6 Monaten automatisch löschen (Frist für AGG-Ansprüche); sonst keine Löschung geplant
      loeschenAm: status === "ABSAGE" ? loeschDatum() : null,
    },
  });
  await protokoll(b.id, `Status: ${status}`, "Bewerbung", id);
  revalidatePath(`/personal/bewerbungen/${id}`);
  revalidatePath("/personal/bewerbungen");
}

export async function bewerbungNotiz(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  await requireBenutzer(NUR_ADMIN);
  await db.bewerbung.update({ where: { id }, data: { notiz: encrypt(text(fd, "notiz")) } });
  revalidatePath(`/personal/bewerbungen/${id}`);
  return { ok: "Notiz gespeichert." };
}

/** Zusage: Bewerber als Mitarbeiter anlegen. Die Bewerbung selbst wird 6 Monate später gelöscht. */
export async function bewerberEinstellen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  const bw = await db.bewerbung.findUnique({ where: { id }, select: { name: true, kontakt: true, angaben: true, stelle: true, mitarbeiterId: true } });
  if (!bw) return;
  if (bw.mitarbeiterId) redirect(`/personal/${bw.mitarbeiterId}`);
  const angaben = (() => { try { return JSON.parse(decrypt(bw.angaben) ?? "{}"); } catch { return {}; } })();
  const kontakt = (() => { try { return JSON.parse(decrypt(bw.kontakt) ?? "{}"); } catch { return {}; } })();
  const name = decrypt(bw.name) ?? "";
  const nachname = angaben.nachname || name.split(" ").pop() || name;
  const vorname = angaben.vorname || name.split(" ").slice(0, -1).join(" ") || "–";
  const m = await db.mitarbeiter.create({
    data: {
      vorname, nachname,
      position: bw.stelle.replace(/\s*\(m\/w\/d\)/, "").slice(0, 80),
      telefon: encrypt(kontakt.telefon), email: encrypt(kontakt.email),
      fuehrerschein: angaben.fuehrerschein === "Ja" ? "B" : null,
      notizen: encrypt(`Aus Bewerbung über die Webseite übernommen (${new Date().toLocaleDateString("de-DE")}).`),
    },
  });
  await db.bewerbung.update({ where: { id }, data: { status: "ZUSAGE", mitarbeiterId: m.id, beantwortetAm: new Date(), loeschenAm: loeschDatum() } });
  await protokoll(b.id, "eingestellt", "Bewerbung", id, m.id);
  redirect(`/personal/${m.id}`);
}

export async function bewerbungLoeschen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  await db.bewerbung.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Bewerbung", id);
  redirect("/personal/bewerbungen");
}
