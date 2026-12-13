// Kontrollierte Dublettenprüfung (reine Logik, ohne Datenbank – siehe dubletten.ts).
// Gilt als möglicher Doppelter: gleiche E-Mail, gleiche Telefonnummer (letzte 8 Ziffern),
// gleicher Firmenname (ohne Rechtsform) oder gleicher Vor- und Nachname mit gleicher PLZ bzw. gleichem Ort.
// Das CRM legt nie selbst zusammen: Es zeigt Treffer, der Mensch entscheidet.

export type KundeVergleich = {
  id: string;
  firma?: string | null;
  vorname?: string | null;
  nachname?: string | null;
  plz?: string | null;
  ort?: string | null;
  emails?: (string | null | undefined)[];
  telefone?: (string | null | undefined)[];
};

export type Treffer = { id: string; gruende: string[] };

const RECHTSFORM = /\b(gmbh|mbh|ug|haftungsbeschränkt|ag|kg|ohg|gbr|e\.?\s?k\.?|e\.?\s?v\.?|co|und|&|inh\.?|inhaber)\b/g;

export const normFirma = (s?: string | null) =>
  (s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(RECHTSFORM, " ").replace(/[^a-z0-9]+/g, " ").trim();
export const normName = (s?: string | null) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z]+/g, "");
export const normMail = (s?: string | null) => (s ?? "").trim().toLowerCase();
/** Nur Ziffern, +49/0049 → 0. Mindestens 6 Ziffern, sonst leer. */
export const normTelefon = (s?: string | null) => {
  const z = (s ?? "").replace(/[^\d+]/g, "").replace(/^\+/, "00").replace(/^0049/, "0").replace(/^49(?=1|[2-9]\d{6})/, "0");
  return z.length >= 6 ? z : "";
};
const gleichTel = (a: string, b: string) => !!a && !!b && a.slice(-8) === b.slice(-8);

export function dublettenBewerten(neu: Omit<KundeVergleich, "id">, alle: KundeVergleich[], max = 5): Treffer[] {
  const mails = (neu.emails ?? []).map(normMail).filter(Boolean);
  const tels = (neu.telefone ?? []).map(normTelefon).filter(Boolean);
  const firma = normFirma(neu.firma);
  const vn = normName(neu.vorname);
  const nn = normName(neu.nachname);
  const ort = normName(neu.ort);
  const plz = (neu.plz ?? "").trim();
  const treffer: Treffer[] = [];
  for (const k of alle) {
    const g: string[] = [];
    const kMails = (k.emails ?? []).map(normMail).filter(Boolean);
    const kTels = (k.telefone ?? []).map(normTelefon).filter(Boolean);
    if (mails.some((m) => kMails.includes(m))) g.push("gleiche E-Mail");
    if (tels.some((t) => kTels.some((x) => gleichTel(t, x)))) g.push("gleiche Telefonnummer");
    if (firma.length >= 3 && firma === normFirma(k.firma)) g.push("gleicher Firmenname");
    if (nn && nn === normName(k.nachname) && (!vn || !normName(k.vorname) || vn === normName(k.vorname))) {
      if (plz && plz === (k.plz ?? "").trim()) g.push("gleicher Name und gleiche PLZ");
      else if (ort && ort === normName(k.ort)) g.push("gleicher Name und gleicher Ort");
    }
    if (g.length) treffer.push({ id: k.id, gruende: g });
  }
  return treffer.sort((a, b) => b.gruende.length - a.gruende.length).slice(0, max);
}
