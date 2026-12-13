"use server";
// Sicherheitslage: Echtheitsprüfung der Protokoll-Kette auf Knopfdruck. Nur für den Chef (ADMIN).
import { revalidatePath } from "next/cache";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { protokollPruefenUndMerken } from "@/lib/protokoll";
import { sicherheitsereignis } from "@/lib/sicherheitsereignis";
import type { FormZustand } from "@/components/formular";

export async function ketteJetztPruefen(_: FormZustand): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const e = await protokollPruefenUndMerken("chef");
  await sicherheitsereignis(b.id, e.ok ? "Kette geprüft: in Ordnung" : "Kette geprüft: FEHLER", "kette", `${e.geprueft} Einträge`, "Protokoll");
  revalidatePath("/sicherheit/lage");
  return e.ok
    ? { ok: `Protokoll-Kette in Ordnung: ${e.geprueft} Einträge geprüft.` }
    : { fehler: `Protokoll-Kette beschädigt (${e.fehler.length} Fehler). Details unter Sicherheit › Änderungsprotokoll › Echtheit prüfen.` };
}
