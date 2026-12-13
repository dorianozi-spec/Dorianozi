// Textvorlage für die E-Mail-Erinnerung an den Kunden
import { datum, kundenName, ART_TEXT } from "./format";

export type ErinnerungsArt = "dichtheit" | "wartung";

export const FIRMA = process.env.FIRMA_NAME ?? "OZ Kälte & Klimatechnik";

export function anrede(k: { typ: string; anrede?: string | null; nachname?: string | null }, ansprechpartner?: string | null): string {
  if (ansprechpartner) return `Guten Tag ${ansprechpartner},`;
  if (k.anrede === "Herr" && k.nachname) return `Sehr geehrter Herr ${k.nachname},`;
  if (k.anrede === "Frau" && k.nachname) return `Sehr geehrte Frau ${k.nachname},`;
  if (k.nachname && k.typ === "PRIVAT") return `Guten Tag ${k.nachname},`;
  return "Sehr geehrte Damen und Herren,";
}

export function erinnerungsText(p: {
  was: ErinnerungsArt;
  kunde: { typ: string; anrede?: string | null; vorname?: string | null; nachname?: string | null; firma?: string | null };
  ansprechpartner?: string | null;
  anlage: { bezeichnung: string; art: string; kaeltemittel?: string | null };
  standort: { bezeichnung: string; strasse?: string | null; plz?: string | null; ort?: string | null };
  letzte: Date | null;
  naechste: Date | null;
  absender: string;
}): { betreff: string; text: string } {
  const artText = ART_TEXT[p.anlage.art] ?? "Anlage";
  const ortText = [p.standort.strasse, [p.standort.plz, p.standort.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const standort = ortText ? `${p.standort.bezeichnung} (${ortText})` : p.standort.bezeichnung;
  const ueberfaellig = !!p.naechste && p.naechste < new Date();
  const faelligSatz = (was: string) =>
    p.naechste ? (ueberfaellig ? `war die nächste ${was} bereits am ${datum(p.naechste)} fällig.` : `ist die nächste ${was} bis zum ${datum(p.naechste)} fällig.`) : "";

  let betreff: string;
  let kern: string;
  if (p.was === "dichtheit") {
    betreff = `Dichtheitsprüfung Ihrer ${artText} „${p.anlage.bezeichnung}“${p.naechste ? ` – fällig ${datum(p.naechste)}` : ""}`;
    kern =
      (p.letzte
        ? `die letzte Dichtheitsprüfung Ihrer ${artText} „${p.anlage.bezeichnung}“ am Standort ${standort} haben wir am ${datum(p.letzte)} durchgeführt.`
        : `für Ihre ${artText} „${p.anlage.bezeichnung}“ am Standort ${standort} steht die Dichtheitsprüfung an.`) +
      (p.naechste
        ? ` Nach der F-Gas-Verordnung (EU) 2024/573 ${faelligSatz("Prüfung")}`
        : "") +
      `\n\nDie regelmäßige Dichtheitsprüfung ist für Sie als Betreiber gesetzlich vorgeschrieben und wird im Anlagenlogbuch dokumentiert.`;
  } else {
    betreff = `Wartung Ihrer ${artText} „${p.anlage.bezeichnung}“${p.naechste ? ` – fällig ${datum(p.naechste)}` : ""}`;
    kern =
      (p.letzte
        ? `die letzte Wartung Ihrer ${artText} „${p.anlage.bezeichnung}“ am Standort ${standort} haben wir am ${datum(p.letzte)} durchgeführt.`
        : `für Ihre ${artText} „${p.anlage.bezeichnung}“ am Standort ${standort} steht eine Wartung an.`) +
      (p.naechste ? ` Damit ${faelligSatz("Wartung")}` : "") +
      `\n\nEine regelmäßige Wartung sorgt für einen sicheren, sparsamen Betrieb und eine lange Lebensdauer Ihrer Anlage.`;
  }

  const text =
    `${anrede(p.kunde, p.ansprechpartner)}\n\n${kern}\n\n` +
    `Gern vereinbaren wir einen Termin mit Ihnen. Antworten Sie einfach auf diese E-Mail oder rufen Sie uns an.\n\n` +
    `Wenn Sie keine Erinnerungen mehr von uns erhalten möchten, genügt eine kurze Antwort auf diese E-Mail.\n\n` +
    `Mit freundlichen Grüßen\n${p.absender}\n${FIRMA}`;
  return { betreff, text };
}

export function mailtoLink(an: string, betreff: string, text: string): string {
  return `mailto:${encodeURIComponent(an)}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;
}

/** Braucht diese Anlage eine Erinnerung? (Termin in ≤ 6 Wochen oder überfällig, seit 60 Tagen keine Erinnerung) */
export function erinnerungFaellig(naechste: Date | null, letzteErinnerung: Date | null, heute = new Date()): boolean {
  if (!naechste) return false;
  const tage = (naechste.getTime() - heute.getTime()) / 86_400_000;
  if (tage > 42) return false;
  if (letzteErinnerung && (heute.getTime() - letzteErinnerung.getTime()) / 86_400_000 < 60) return false;
  return true;
}
