// Etappe 4: Rechenkern für Stundensatz, Positionen und Belegsummen (rein, ohne Datenbank – gut testbar).

export type StundensatzEingabe = {
  // Lohn
  lohnStunde: number; // Ø Bruttostundenlohn der Monteure
  monteure: number; // Anzahl produktiver Monteure (Chef nur, wenn er selbst verrechenbar mitarbeitet)
  sonderzahlungenProzent: number; // Urlaubs-/Weihnachtsgeld, VWL, Prämien – in % vom Jahreslohn
  // Arbeitszeit → verkaufbare Stunden
  wochenstunden: number;
  urlaubstage: number;
  feiertage: number;
  krankheitstage: number;
  produktivquote: number; // Anteil der Anwesenheit, der beim Kunden abgerechnet wird (Rest: Fahrt, Lager, Werkstatt, Schulung)
  // Arbeitgeberkosten in % vom Bruttolohn
  svAgProzent: number; // AG-Anteil Renten-, Kranken-, Pflege-, Arbeitslosenversicherung
  bgProzent: number; // Berufsgenossenschaft
  umlagenProzent: number; // U1/U2, Insolvenzgeldumlage, sonstige
  // Gemeinkosten pro Jahr
  miete: number;
  fahrzeuge: number;
  versicherungen: number;
  buero: number;
  werkzeug: number;
  unternehmerlohn: number;
  sonstiges: number;
  // Zuschläge
  wagnisGewinnProzent: number;
  materialAufschlagProzent: number;
};

export const STUNDENSATZ_STANDARD: StundensatzEingabe = {
  lohnStunde: 21,
  monteure: 2,
  sonderzahlungenProzent: 5,
  wochenstunden: 38,
  urlaubstage: 30,
  feiertage: 10,
  krankheitstage: 10,
  produktivquote: 80,
  svAgProzent: 21.2,
  bgProzent: 3,
  umlagenProzent: 2.5,
  miete: 9600,
  fahrzeuge: 0,
  versicherungen: 0,
  buero: 6000,
  werkzeug: 4000,
  unternehmerlohn: 30000,
  sonstiges: 3000,
  wagnisGewinnProzent: 10,
  materialAufschlagProzent: 25,
};

/** Stundenverrechnungssatz Schritt für Schritt (alle Werte netto). */
export function stundensatz(e: StundensatzEingabe) {
  const bezahlteStunden = e.wochenstunden * 52;
  const tag = e.wochenstunden / 5;
  const ausfallStunden = Math.min(bezahlteStunden, (e.urlaubstage + e.feiertage + e.krankheitstage) * tag);
  const anwesend = bezahlteStunden - ausfallStunden;
  const produktiveStunden = Math.max(1, anwesend * Math.min(1, Math.max(0.05, e.produktivquote / 100)));
  const jahreslohn = e.lohnStunde * bezahlteStunden * (1 + e.sonderzahlungenProzent / 100);
  const agKosten = jahreslohn * ((e.svAgProzent + e.bgProzent + e.umlagenProzent) / 100);
  const personalJahr = jahreslohn + agKosten; // je Monteur
  const lohnkosten = personalJahr / produktiveStunden;
  const gemeinkostenJahr = e.miete + e.fahrzeuge + e.versicherungen + e.buero + e.werkzeug + e.unternehmerlohn + e.sonstiges;
  const stundenGesamt = produktiveStunden * Math.max(1, e.monteure);
  const gemeinkosten = gemeinkostenJahr / stundenGesamt;
  const selbstkosten = lohnkosten + gemeinkosten;
  const verrechnungssatz = selbstkosten * (1 + e.wagnisGewinnProzent / 100);
  return {
    bezahlteStunden: Math.round(bezahlteStunden),
    ausfallStunden: Math.round(ausfallStunden),
    anwesend: Math.round(anwesend),
    produktiveStunden: Math.round(produktiveStunden),
    stundenGesamt: Math.round(stundenGesamt),
    jahreslohn: rund(jahreslohn),
    agKosten: rund(agKosten),
    personalJahr: rund(personalJahr),
    direktlohn: rund(e.lohnStunde),
    lohnnebenkosten: rund(lohnkosten - e.lohnStunde), // AG-Anteile, Sonderzahlungen, bezahlte Ausfall- und Nebenzeiten
    lohnnebenkostenProzent: rund(((lohnkosten - e.lohnStunde) / e.lohnStunde) * 100),
    lohnkosten: rund(lohnkosten),
    gemeinkostenJahr: rund(gemeinkostenJahr),
    gemeinkosten: rund(gemeinkosten),
    selbstkosten: rund(selbstkosten),
    gewinn: rund(verrechnungssatz - selbstkosten),
    verrechnungssatz: rund(verrechnungssatz),
    zuschlagProzent: rund(((verrechnungssatz - e.lohnStunde) / e.lohnStunde) * 100),
    umsatzZiel: rund(verrechnungssatz * stundenGesamt), // nötiger Lohn-Umsatz pro Jahr
  };
}

export const rund = (n: number) => Math.round(n * 100) / 100;

export type Position = {
  art: "MATERIAL" | "LOHN" | "PAUSCHAL" | "TEXT";
  bezeichnung: string;
  beschreibung?: string | null;
  menge: number;
  einheit: string;
  ekPreis?: number | null;
  einzelpreis: number;
  alternativ?: boolean;
  materialId?: string | null;
};

export const positionGesamt = (p: Position) => (p.art === "TEXT" ? 0 : rund(p.menge * p.einzelpreis));
const zaehlt = (p: Position) => p.art !== "TEXT" && !p.alternativ;

/** Summen eines Belegs. abzug = bereits gestellte Abschläge (netto), nur bei Schlussrechnung. */
export function belegSummen(positionen: Position[], mwstSatz: number, rabattProzent = 0, abzugNetto = 0) {
  const zwischen = rund(positionen.filter(zaehlt).reduce((s, p) => s + positionGesamt(p), 0));
  const rabatt = rund(zwischen * (rabattProzent / 100));
  const gesamtNetto = rund(zwischen - rabatt);
  const netto = rund(gesamtNetto - abzugNetto);
  const mwst = rund(netto * (mwstSatz / 100));
  const lohnNetto = positionen.filter((p) => zaehlt(p) && p.art === "LOHN").reduce((s, p) => s + positionGesamt(p), 0) * (1 - rabattProzent / 100);
  return { zwischen, rabatt, gesamtNetto, abzugNetto: rund(abzugNetto), netto, mwst, brutto: rund(netto + mwst), lohnBrutto: rund(lohnNetto * (1 + mwstSatz / 100)) };
}

/** Interne Nachkalkulation: Einkauf, Deckungsbeitrag, Marge. */
export function auswertung(positionen: Position[], rabattProzent = 0, selbstkostenStunde = 0) {
  const p = positionen.filter(zaehlt);
  const faktor = 1 - rabattProzent / 100;
  const materialVk = p.filter((x) => x.art === "MATERIAL").reduce((s, x) => s + positionGesamt(x), 0) * faktor;
  const materialEk = p.filter((x) => x.art === "MATERIAL").reduce((s, x) => s + x.menge * (x.ekPreis ?? 0), 0);
  const lohnVk = p.filter((x) => x.art === "LOHN").reduce((s, x) => s + positionGesamt(x), 0) * faktor;
  const stunden = p.filter((x) => x.art === "LOHN").reduce((s, x) => s + (/(std|h)/i.test(x.einheit) ? x.menge : 0), 0);
  const lohnKosten = stunden * selbstkostenStunde;
  const pauschal = p.filter((x) => x.art === "PAUSCHAL").reduce((s, x) => s + positionGesamt(x), 0) * faktor;
  const pauschalEk = p.filter((x) => x.art === "PAUSCHAL").reduce((s, x) => s + x.menge * (x.ekPreis ?? 0), 0);
  const umsatz = materialVk + lohnVk + pauschal;
  const kosten = materialEk + lohnKosten + pauschalEk;
  const db = umsatz - kosten;
  return {
    umsatz: rund(umsatz), materialEk: rund(materialEk), materialVk: rund(materialVk),
    materialAufschlag: materialEk > 0 ? rund(((materialVk - materialEk) / materialEk) * 100) : null,
    stunden: rund(stunden), lohnVk: rund(lohnVk), lohnKosten: rund(lohnKosten),
    kosten: rund(kosten), deckungsbeitrag: rund(db), marge: umsatz > 0 ? rund((db / umsatz) * 100) : 0,
  };
}

export const vkAusEk = (ek: number, aufschlagProzent: number) => rund(ek * (1 + aufschlagProzent / 100));

export const BELEG_TEXT: Record<string, string> = { ANGEBOT: "Angebot", RECHNUNG: "Rechnung", ABSCHLAG: "Abschlagsrechnung", SCHLUSS: "Schlussrechnung" };
export const BELEG_KUERZEL: Record<string, string> = { ANGEBOT: "A", RECHNUNG: "R", ABSCHLAG: "R", SCHLUSS: "R" };
export const STATUS_TEXT: Record<string, string> = { ENTWURF: "Entwurf", OFFEN: "Offen", ANGENOMMEN: "Angenommen", ABGELEHNT: "Abgelehnt", BEZAHLT: "Bezahlt", STORNIERT: "Storniert" };
export const STATUS_STIL: Record<string, string> = {
  ENTWURF: "bg-slate-100 text-slate-700", OFFEN: "bg-oz-100 text-oz-700", ANGENOMMEN: "bg-emerald-100 text-emerald-800",
  ABGELEHNT: "bg-slate-100 text-slate-500 line-through", BEZAHLT: "bg-emerald-100 text-emerald-800", STORNIERT: "bg-slate-100 text-slate-500 line-through",
};
export const PROJEKT_STATUS_TEXT: Record<string, string> = { ANFRAGE: "Anfrage", ANGEBOT: "Angebot raus", AUFTRAG: "Auftrag", IN_ARBEIT: "In Arbeit", ERLEDIGT: "Erledigt", ABGERECHNET: "Abgerechnet", VERLOREN: "Verloren" };

export type Firmendaten = {
  name: string; zusatz: string; strasse: string; plzOrt: string; telefon: string; email: string; web: string;
  steuernummer: string; ustId: string; bank: string; iban: string; bic: string; geschaeftsfuehrer: string; handelsregister: string;
  zahlungszielTage: number; angebotGueltigTage: number;
  einleitungAngebot: string; schlussAngebot: string; einleitungRechnung: string; schlussRechnung: string;
};

export const FIRMA_STANDARD: Firmendaten = {
  name: "OZ Kälte & Klimatechnik GmbH", zusatz: "", strasse: "", plzOrt: "", telefon: "", email: "", web: "oz-kaelte.de",
  steuernummer: "", ustId: "", bank: "", iban: "", bic: "", geschaeftsfuehrer: "Dorian Ozimkiewicz", handelsregister: "",
  zahlungszielTage: 14, angebotGueltigTage: 30,
  einleitungAngebot: "vielen Dank für Ihre Anfrage. Gerne bieten wir Ihnen folgende Leistungen an:",
  schlussAngebot: "Wir freuen uns auf Ihren Auftrag. Bei Fragen sind wir jederzeit für Sie da.",
  einleitungRechnung: "für die ausgeführten Arbeiten erlauben wir uns, wie folgt abzurechnen:",
  schlussRechnung: "Bitte überweisen Sie den Betrag ohne Abzug bis zum genannten Fälligkeitsdatum. Vielen Dank für Ihren Auftrag!",
};

export type KatalogPreis = { id: string; bezeichnung: string; einheit: string; kategorie: string; ekPreis: number | null; vkPreis: number | null };

export const katalogVk = (k: KatalogPreis, aufschlag: number) => k.vkPreis ?? (k.ekPreis !== null ? vkAusEk(k.ekPreis, aufschlag) : 0);

const minuten = (hhmm: unknown) => {
  const m = typeof hhmm === "string" ? /^(\d{1,2}):(\d{2})$/.exec(hhmm) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Aus einem Arbeitsbericht/Protokoll Rechnungspositionen machen: Arbeitszeit, Anfahrt, Material, Kältemittel. */
export function positionenAusProtokoll(
  p: { titel: string; nummer: string; werte: Record<string, unknown>; kaeltemittel?: string | null },
  katalog: KatalogPreis[],
  satz: number,
  aufschlag: number,
): Position[] {
  const w = p.werte;
  const r: Position[] = [];
  const von = minuten(w.von), bis = minuten(w.bis);
  let stunden = von !== null && bis !== null && bis > von ? (bis - von - (Number(w.pause) || 0)) / 60 : 1;
  stunden = Math.max(0.25, Math.ceil(stunden * 4) / 4); // auf Viertelstunden aufrunden
  const taetigkeit = typeof w.taetigkeit === "string" ? w.taetigkeit : null;
  r.push({ art: "LOHN", bezeichnung: `Arbeitszeit Monteur – ${p.titel} (${p.nummer})`, beschreibung: taetigkeit, menge: stunden, einheit: "Std.", einzelpreis: satz });
  const fahrt = Number(w.fahrzeit) || 0;
  if (fahrt > 0) r.push({ art: "LOHN", bezeichnung: "Fahrzeit", menge: Math.ceil((fahrt / 60) * 4) / 4, einheit: "Std.", einzelpreis: satz });
  const finde = (bez: string) => katalog.find((k) => k.bezeichnung.toLowerCase() === bez.toLowerCase());
  if (Array.isArray(w.material))
    for (const m of w.material as { bez: string; menge: string; einheit: string }[]) {
      const k = finde(m.bez);
      r.push({ art: "MATERIAL", bezeichnung: m.bez, menge: Number(String(m.menge).replace(",", ".")) || 1, einheit: m.einheit || k?.einheit || "Stk.", ekPreis: k?.ekPreis ?? null, einzelpreis: k ? katalogVk(k, aufschlag) : 0, materialId: k?.id ?? null });
    }
  const kg = Number(w.nachgefuelltKg) || 0;
  if (kg > 0) {
    const k = katalog.find((x) => x.kategorie === "Kältemittel" && p.kaeltemittel && x.bezeichnung.includes(p.kaeltemittel)) ?? katalog.find((x) => x.kategorie === "Kältemittel");
    r.push({ art: "MATERIAL", bezeichnung: `Kältemittel ${p.kaeltemittel ?? ""} nachgefüllt`.replace("  ", " "), menge: kg, einheit: "kg", ekPreis: k?.ekPreis ?? null, einzelpreis: k ? katalogVk(k, aufschlag) : 0, materialId: k?.id ?? null });
  }
  return r;
}

export const AUSGABE_KATEGORIEN = ["Material", "Kältemittel", "Werkzeug", "Fahrzeug / Sprit", "Fremdleistung", "Büro / Software", "Telefon / Internet", "Miete", "Versicherung", "Werbung", "Sonstiges"];
