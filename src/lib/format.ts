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

/** Lesbare Schriftfarbe (weiß oder schwarz) auf einer frei gewählten Hintergrundfarbe, z. B. Mitarbeiterfarbe (WCAG-Kontrast). */
export function schriftAuf(hex: string | null | undefined): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return "#ffffff";
  const kanal = (i: number) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * kanal(0) + 0.7152 * kanal(2) + 0.0722 * kanal(4);
  // Schwarz statt Nachtblau: nur so erreicht jede beliebige Farbe mit weiß ODER schwarz mindestens 4,5:1
  return (1.05 / (l + 0.05)) >= (l + 0.05) / 0.05 ? "#ffffff" : "#000000";
}

/** Zahl deutsch formatiert, höchstens 2 Nachkommastellen ("1,25"). */
export function zahl(n: number | null | undefined): string {
  return n == null ? "" : n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}
