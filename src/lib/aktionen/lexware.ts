"use server";
import { revalidatePath } from "next/cache";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { protokoll } from "@/lib/protokoll";
import { lexwareAktiv, verbindungTesten, allesUebertragen, zahlungenAbgleichen } from "@/lib/lexware-api";
import type { FormZustand } from "@/components/formular";

const nichtAktiv = { fehler: "Lexware ist noch nicht verbunden (LEXWARE_API_KEY fehlt)." };

export async function lexwareTesten(_: FormZustand): Promise<FormZustand> {
  await requireBenutzer(NUR_ADMIN);
  if (!lexwareAktiv()) return nichtAktiv;
  try { return { ok: `Verbindung steht: ${await verbindungTesten()}` }; } catch (e) { return { fehler: (e as Error).message }; }
}

export async function lexwareSenden(_: FormZustand): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  if (!lexwareAktiv()) return nichtAktiv;
  try {
    const r = await allesUebertragen();
    await protokoll(b.id, "an Lexware übertragen", "Einstellung", "lexware", `${r.kunden} Kunden, ${r.rechnungen} Rechnungen, ${r.ausgaben} Ausgaben`, { kategorie: "export" });
    revalidatePath("/integrationen");
    const t = `${r.kunden} Kunden, ${r.rechnungen} Rechnungen und ${r.ausgaben} Eingangsbelege übertragen.`;
    return r.fehler.length ? { fehler: `${t} Probleme: ${r.fehler.slice(0, 3).join(" · ")}` } : { ok: t };
  } catch (e) { return { fehler: (e as Error).message }; }
}

export async function lexwareZahlungen(_: FormZustand): Promise<FormZustand> {
  await requireBenutzer(NUR_ADMIN);
  if (!lexwareAktiv()) return nichtAktiv;
  try {
    const n = await zahlungenAbgleichen();
    revalidatePath("/belege");
    return { ok: n ? `${n} Rechnung(en) als bezahlt markiert.` : "Keine neuen Zahlungen gefunden." };
  } catch (e) { return { fehler: (e as Error).message }; }
}
