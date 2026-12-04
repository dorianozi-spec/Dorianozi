// Feld-Definitionen für einfache Stammdaten-Formulare (Personal, Fahrzeuge, Versicherungen …).
// Eine Definition beschreibt Formular, Auslesen, Verschlüsselung und Anzeige zugleich.
import { encrypt, decrypt } from "./crypto";
import { datum, ganzzahl, haken, text, zahl } from "./formdaten";
import { datum as datumText, datumInput } from "./format";

export type StammFeld = {
  name: string;
  label: string;
  typ?: "text" | "lang" | "datum" | "zahl" | "ganzzahl" | "euro" | "auswahl" | "haken" | "farbe";
  optionen?: [string, string][];
  pflicht?: boolean;
  geheim?: boolean; // verschlüsselt speichern
  hinweis?: string;
  breit?: boolean; // ganze Zeile
};
export type StammGruppe = { titel: string; hinweis?: string; felder: StammFeld[] };

export function stammAuslesen(gruppen: StammGruppe[], fd: FormData) {
  const d: Record<string, unknown> = {};
  for (const g of gruppen)
    for (const f of g.felder) {
      let v: unknown;
      switch (f.typ) {
        case "datum": v = datum(fd, f.name); break;
        case "zahl": case "euro": v = zahl(fd, f.name); break;
        case "ganzzahl": v = ganzzahl(fd, f.name); break;
        case "haken": v = haken(fd, f.name); break;
        default: v = text(fd, f.name);
      }
      if (f.geheim) v = encrypt(v as string | null);
      d[f.name] = v;
    }
  return d;
}

export function stammFehlt(gruppen: StammGruppe[], d: Record<string, unknown>): string | null {
  for (const g of gruppen) for (const f of g.felder) if (f.pflicht && (d[f.name] === null || d[f.name] === undefined)) return `Bitte „${f.label}“ ausfüllen.`;
  return null;
}

/** Werte für das Formular (entschlüsselt, Datum als yyyy-mm-dd). */
export function stammWerte(gruppen: StammGruppe[], obj: Record<string, unknown> | null): Record<string, string | boolean> {
  const w: Record<string, string | boolean> = {};
  if (!obj) return w;
  for (const g of gruppen)
    for (const f of g.felder) {
      const v = obj[f.name];
      if (f.typ === "haken") w[f.name] = Boolean(v);
      else if (v instanceof Date) w[f.name] = datumInput(v);
      else if (f.geheim) w[f.name] = decrypt(v as string | null) ?? "";
      else w[f.name] = v === null || v === undefined ? "" : String(v);
    }
  return w;
}

export const euro = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);

/** Anzeige-Text für ein Feld. */
export function stammText(f: StammFeld, obj: Record<string, unknown>): string {
  const v = obj[f.name];
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return datumText(v);
  if (f.typ === "haken") return v ? "Ja" : "Nein";
  if (f.typ === "euro") return euro(v as number);
  if (f.geheim) return decrypt(v as string) ?? "";
  if (f.optionen) return f.optionen.find(([k]) => k === v)?.[1] ?? String(v);
  return String(v);
}
