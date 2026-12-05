"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { text } from "@/lib/formdaten";
import type { FormZustand } from "@/components/formular";

export async function materialAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  await requireBenutzer(DARF_BEARBEITEN);
  const bezeichnung = text(fd, "bezeichnung");
  if (!bezeichnung) return { fehler: "Bitte eine Bezeichnung angeben." };
  const vorhanden = await db.material.findUnique({ where: { bezeichnung } });
  if (vorhanden) {
    await db.material.update({ where: { id: vorhanden.id }, data: { aktiv: true } });
  } else {
    await db.material.create({ data: { bezeichnung, einheit: text(fd, "einheit") ?? "Stk.", kategorie: text(fd, "kategorie") ?? "Sonstiges" } });
  }
  revalidatePath("/material");
  return { ok: `„${bezeichnung}“ ist im Katalog.` };
}

export async function materialUmschalten(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  const m = await db.material.findUniqueOrThrow({ where: { id } });
  await db.material.update({ where: { id }, data: { aktiv: !m.aktiv } });
  revalidatePath("/material");
}
