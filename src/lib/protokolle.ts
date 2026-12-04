// Definition der Protokoll-Formulare. Neue Felder können hier einfach ergänzt werden –
// Formular, Anzeige und PDF passen sich automatisch an.

export type ProtokollTyp = "ARBEITSBERICHT" | "WARTUNG_KLIMA" | "WARTUNG_KAELTE" | "DICHTHEIT";

export type Feld =
  | { typ: "check"; key: string; label: string }
  | { typ: "zahl"; key: string; label: string; einheit?: string }
  | { typ: "text"; key: string; label: string; mehrzeilig?: boolean; pflicht?: boolean }
  | { typ: "auswahl"; key: string; label: string; optionen: string[]; pflicht?: boolean }
  | { typ: "zeit"; key: string; label: string }
  | { typ: "material"; key: string; label: string };

export type Abschnitt = { titel: string; hinweis?: string; optional?: boolean; felder: Feld[] };

export type Definition = {
  typ: ProtokollTyp;
  titel: string;
  kurz: string;
  ordner: string; // Unterordner im Backup
  braucheAnlage: boolean;
  abschnitte: Abschnitt[];
};

export const CHECK_WERTE: Record<string, string> = { ok: "OK", mangel: "Mangel", na: "entfällt" };

const KAELTEMITTEL_ABSCHNITT: Abschnitt = {
  titel: "Kältemittel",
  hinweis: "Wird automatisch ins Anlagen-Logbuch übernommen.",
  felder: [
    { typ: "zahl", key: "nachgefuelltKg", label: "Nachgefüllt", einheit: "kg" },
    { typ: "zahl", key: "zurueckgewonnenKg", label: "Zurückgewonnen", einheit: "kg" },
  ],
};

const MESSWERTE_KREISLAUF: Feld[] = [
  { typ: "zahl", key: "niederdruck", label: "Niederdruck", einheit: "bar" },
  { typ: "zahl", key: "hochdruck", label: "Hochdruck", einheit: "bar" },
  { typ: "zahl", key: "ueberhitzung", label: "Überhitzung", einheit: "K" },
  { typ: "zahl", key: "unterkuehlung", label: "Unterkühlung", einheit: "K" },
];

const DICHTHEIT_MIT: Feld = {
  typ: "auswahl",
  key: "dichtheitMit",
  label: "Dichtheitsprüfung mit durchgeführt?",
  optionen: ["nein", "ja – dicht", "ja – undicht"],
};

const ABSCHLUSS: Abschnitt = {
  titel: "Mängel & Bemerkungen",
  felder: [{ typ: "text", key: "maengel", label: "Mängel / Empfehlungen / Bemerkungen", mehrzeilig: true }],
};

export const DEFINITIONEN: Record<ProtokollTyp, Definition> = {
  ARBEITSBERICHT: {
    typ: "ARBEITSBERICHT",
    titel: "Arbeitsbericht",
    kurz: "Arbeitsbericht",
    ordner: "Arbeitsberichte",
    braucheAnlage: false,
    abschnitte: [
      {
        titel: "Zeiten",
        felder: [
          { typ: "zeit", key: "von", label: "Arbeitsbeginn" },
          { typ: "zeit", key: "bis", label: "Arbeitsende" },
          { typ: "zahl", key: "pause", label: "Pause", einheit: "Min." },
          { typ: "zahl", key: "fahrzeit", label: "Fahrzeit", einheit: "Min." },
        ],
      },
      {
        titel: "Ausgeführte Arbeiten",
        felder: [
          { typ: "text", key: "taetigkeit", label: "Tätigkeit", mehrzeilig: true, pflicht: true },
          { typ: "auswahl", key: "erledigt", label: "Auftrag erledigt?", optionen: ["ja", "nein – Folgetermin nötig"] },
        ],
      },
      { titel: "Material", felder: [{ typ: "material", key: "material", label: "Verbrauchtes Material" }] },
    ],
  },

  WARTUNG_KLIMA: {
    typ: "WARTUNG_KLIMA",
    titel: "Wartungsprotokoll Klimaanlage",
    kurz: "Wartung Klima",
    ordner: "Wartungsprotokolle",
    braucheAnlage: true,
    abschnitte: [
      {
        titel: "Innengerät",
        felder: [
          { typ: "check", key: "ig_filter", label: "Luftfilter gereinigt / gewechselt" },
          { typ: "check", key: "ig_verdampfer", label: "Verdampfer gereinigt" },
          { typ: "check", key: "ig_desinfektion", label: "Desinfektion durchgeführt" },
          { typ: "check", key: "ig_kondensat", label: "Kondensatablauf / Pumpe geprüft" },
        ],
      },
      {
        titel: "Außengerät",
        felder: [
          { typ: "check", key: "ag_verfluessiger", label: "Verflüssiger gereinigt" },
          { typ: "check", key: "ag_ventilator", label: "Ventilator / Befestigung geprüft" },
          { typ: "check", key: "ag_leitungen", label: "Kältemittelleitungen / Isolierung" },
        ],
      },
      {
        titel: "Elektrik & Funktion",
        felder: [
          { typ: "check", key: "el_anschluesse", label: "Elektrische Anschlüsse / Klemmen" },
          { typ: "check", key: "el_steuerung", label: "Fernbedienung / Regelung" },
          { typ: "check", key: "el_betrieb", label: "Probelauf Kühlen / Heizen" },
          DICHTHEIT_MIT,
        ],
      },
      {
        titel: "Messwerte",
        optional: true,
        felder: [
          { typ: "zahl", key: "raumtemp", label: "Raumtemperatur", einheit: "°C" },
          { typ: "zahl", key: "ausblas", label: "Ausblastemperatur", einheit: "°C" },
          ...MESSWERTE_KREISLAUF,
        ],
      },
      KAELTEMITTEL_ABSCHNITT,
      ABSCHLUSS,
    ],
  },

  WARTUNG_KAELTE: {
    typ: "WARTUNG_KAELTE",
    titel: "Wartungsprotokoll Kälteanlage",
    kurz: "Wartung Kälte",
    ordner: "Wartungsprotokolle",
    braucheAnlage: true,
    abschnitte: [
      {
        titel: "Kältekreislauf",
        felder: [
          { typ: "check", key: "vd_zustand", label: "Verdichter (Geräusch, Vibration, Öl)" },
          { typ: "check", key: "verfluessiger", label: "Verflüssiger gereinigt" },
          { typ: "check", key: "verdampfer", label: "Verdampfer / Abtauung geprüft" },
          { typ: "check", key: "ventilatoren", label: "Ventilatoren geprüft" },
          { typ: "check", key: "schauglas", label: "Schauglas (Füllstand, Feuchte)" },
          { typ: "check", key: "leitungen", label: "Rohrleitungen / Isolierung" },
        ],
      },
      {
        titel: "Sicherheit, Regelung & Kühlstelle",
        felder: [
          { typ: "check", key: "hdnd", label: "Sicherheitseinrichtungen (HD-/ND-Schalter)" },
          { typ: "check", key: "regler", label: "Regler / Temperaturfühler" },
          { typ: "check", key: "elektrik", label: "Elektrik / Schaltschrank" },
          { typ: "check", key: "tuer", label: "Türdichtungen / Türheizung" },
          { typ: "check", key: "tauwasser", label: "Tauwasserablauf / Heizung" },
          DICHTHEIT_MIT,
        ],
      },
      {
        titel: "Messwerte",
        optional: true,
        felder: [
          { typ: "zahl", key: "raum_ist", label: "Raumtemperatur Ist", einheit: "°C" },
          { typ: "zahl", key: "raum_soll", label: "Raumtemperatur Soll", einheit: "°C" },
          ...MESSWERTE_KREISLAUF,
          { typ: "zahl", key: "druckgas", label: "Druckgastemperatur", einheit: "°C" },
        ],
      },
      KAELTEMITTEL_ABSCHNITT,
      ABSCHLUSS,
    ],
  },

  DICHTHEIT: {
    typ: "DICHTHEIT",
    titel: "Dichtheitsprüfung nach VO (EU) 2024/573",
    kurz: "Dichtheitsprüfung",
    ordner: "Dichtheitspruefungen",
    braucheAnlage: true,
    abschnitte: [
      {
        titel: "Prüfung",
        felder: [
          { typ: "auswahl", key: "methode", label: "Prüfmethode", optionen: ["Direkt – elektronisches Lecksuchgerät", "Direkt – Lecksuchspray / Schaum", "Indirekt – Analyse Betriebsparameter", "Leckage-Erkennungssystem"], pflicht: true },
          { typ: "text", key: "geraet", label: "Lecksuchgerät (Typ / Seriennummer)" },
        ],
      },
      {
        titel: "Geprüfte Bauteile",
        felder: [
          { typ: "check", key: "b_verbindungen", label: "Löt-, Bördel- und Schraubverbindungen" },
          { typ: "check", key: "b_ventile", label: "Ventile / Serviceanschlüsse / Druckschalter" },
          { typ: "check", key: "b_verdichter", label: "Verdichter / Wärmetauscher" },
          { typ: "check", key: "b_leitungen", label: "Rohrleitungen (Scheuerstellen, Vibration)" },
        ],
      },
      {
        titel: "Ergebnis",
        felder: [
          { typ: "auswahl", key: "ergebnis", label: "Ergebnis", optionen: ["dicht", "undicht"], pflicht: true },
          { typ: "text", key: "leckstelle", label: "Leckstelle und Maßnahme (nur bei undicht)" },
        ],
      },
      KAELTEMITTEL_ABSCHNITT,
      { titel: "Bemerkungen", felder: [{ typ: "text", key: "bemerkung", label: "Bemerkungen", mehrzeilig: true }] },
    ],
  },
};

export const TYP_REIHENFOLGE: ProtokollTyp[] = ["WARTUNG_KLIMA", "WARTUNG_KAELTE", "DICHTHEIT", "ARBEITSBERICHT"];

export type MaterialZeile = { bez: string; menge: string; einheit: string };
export type Daten = Record<string, string | number | MaterialZeile[] | null>;

export function nummerText(nummer: number, datum: Date): string {
  return `P-${datum.getFullYear()}-${nummer}`;
}

/** Liest die Formulardaten anhand der Definition aus. */
export function datenAusForm(def: Definition, fd: FormData): { daten: Daten; fehler?: string } {
  const daten: Daten = {};
  for (const ab of def.abschnitte) {
    for (const f of ab.felder) {
      if (f.typ === "material") {
        const bez = fd.getAll(`${f.key}_bez`).map(String);
        const menge = fd.getAll(`${f.key}_menge`).map(String);
        const einheit = fd.getAll(`${f.key}_einheit`).map(String);
        daten[f.key] = bez
          .map((b, i) => ({ bez: b.trim().slice(0, 200), menge: (menge[i] ?? "").trim().slice(0, 20), einheit: (einheit[i] ?? "").trim().slice(0, 20) }))
          .filter((z) => z.bez);
        continue;
      }
      const roh = fd.get(`f_${f.key}`);
      const v = typeof roh === "string" ? roh.trim().slice(0, 5000) : "";
      if (f.typ === "zahl") {
        const n = v === "" ? null : Number(v.replace(",", "."));
        daten[f.key] = n !== null && Number.isFinite(n) ? n : null;
      } else if (f.typ === "check") {
        daten[f.key] = v in CHECK_WERTE ? v : null;
      } else if (f.typ === "auswahl") {
        daten[f.key] = f.optionen.includes(v) ? v : null;
      } else {
        daten[f.key] = v || null;
      }
      if ("pflicht" in f && f.pflicht && !daten[f.key]) return { daten, fehler: `Bitte „${f.label}“ ausfüllen.` };
    }
  }
  return { daten };
}

/** Kurzes Ergebnis für Listen und Logbuch. */
export function ergebnisVon(typ: ProtokollTyp, d: Daten): string | null {
  if (typ === "DICHTHEIT") return (d.ergebnis as string) ?? null;
  if (typ === "WARTUNG_KLIMA" || typ === "WARTUNG_KAELTE") {
    const mangel = Object.values(d).some((v) => v === "mangel") || !!d.maengel;
    return mangel ? "Mängel festgestellt" : "ohne Mängel";
  }
  return (d.erledigt as string) === "nein – Folgetermin nötig" ? "Folgetermin nötig" : null;
}

/** Wurde bei diesem Protokoll eine Dichtheitsprüfung gemacht? Ergebnis "dicht"/"undicht" oder null. */
export function dichtheitAus(typ: ProtokollTyp, d: Daten): "dicht" | "undicht" | null {
  if (typ === "DICHTHEIT") return d.ergebnis === "undicht" ? "undicht" : d.ergebnis === "dicht" ? "dicht" : null;
  if (d.dichtheitMit === "ja – dicht") return "dicht";
  if (d.dichtheitMit === "ja – undicht") return "undicht";
  return null;
}

export function wertText(f: Feld, v: unknown): string {
  if (v === null || v === undefined || v === "") return "–";
  if (f.typ === "check") return CHECK_WERTE[v as string] ?? String(v);
  if (f.typ === "zahl") return `${(v as number).toLocaleString("de-DE")}${f.einheit ? ` ${f.einheit}` : ""}`;
  return String(v);
}
