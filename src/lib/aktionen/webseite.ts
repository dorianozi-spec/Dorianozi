"use server";
// Not-Aus für die Formulare der Webseite (Anfragen und Bewerbungen). Nur für den Chef (ADMIN).
import { revalidatePath } from "next/cache";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { protokoll } from "@/lib/protokoll";
import { annahmeSetzen } from "@/lib/dienst";
import type { FormZustand } from "@/components/formular";

export async function webseitenAnnahmeSchalten(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const an = fd.get("an") === "1";
  await annahmeSetzen(an, b.id);
  await protokoll(b.id, an ? "Webseiten-Formulare eingeschaltet" : "Webseiten-Formulare ausgeschaltet (Not-Aus)", "Einstellung", "webseite");
  revalidatePath("/integrationen");
  revalidatePath("/sicherheit/webseite");
  return { ok: an ? "Die Webseite nimmt wieder Anfragen und Bewerbungen an." : "Ausgeschaltet: Die Webseite nimmt keine Anfragen und Bewerbungen mehr an." };
}
