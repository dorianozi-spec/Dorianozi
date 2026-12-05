"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { leadAnnehmen } from "@/lib/lead";
import type { FormZustand } from "@/components/formular";

export async function anfrageSenden(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unbekannt";
  const daten: Record<string, unknown> = Object.fromEntries(fd.entries());
  daten.datenschutz = fd.get("datenschutz") === "on";
  const r = await leadAnnehmen(daten, ip);
  if ("fehler" in r) return { fehler: r.fehler };
  redirect("/anfrage/danke");
}
