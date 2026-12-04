export function datum(d: Date | null | undefined): string {
  if (!d) return "–";
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }).format(d);
}

export function datumInput(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

export function kundenName(k: { typ: string; firma?: string | null; vorname?: string | null; nachname?: string | null }): string {
  if (k.typ === "GEWERBE" && k.firma) return k.firma;
  const n = [k.vorname, k.nachname].filter(Boolean).join(" ");
  return n || k.firma || "(ohne Namen)";
}

export const ART_TEXT: Record<string, string> = { KLIMA: "Klimaanlage", KAELTE: "Kälteanlage", WAERMEPUMPE: "Wärmepumpe" };
export const ROLLE_TEXT: Record<string, string> = { ADMIN: "Chef / Admin", BUERO: "Büro", MONTEUR: "Monteur" };
