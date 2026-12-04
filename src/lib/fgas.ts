// Dichtheitsprüfungs-Intervalle nach F-Gas-Verordnung (EU) 2024/573, Art. 5.
// GWP-Werte nach Anhang I/II der Verordnung (Stand 2024). Angaben ohne Gewähr –
// das Ergebnis ist eine Hilfe und ersetzt nicht die fachliche Prüfung.

// anhang2 = fluorierte Gase nach Anhang II Gruppe 1 (HFO): Prüfpflicht nach kg statt CO₂-Äquivalent
export const KAELTEMITTEL: Record<string, { gwp: number; fgas: boolean; anhang2?: boolean }> = {
  R32: { gwp: 675, fgas: true },
  R134a: { gwp: 1430, fgas: true },
  R404A: { gwp: 3922, fgas: true },
  R407A: { gwp: 2107, fgas: true },
  R407C: { gwp: 1774, fgas: true },
  R407F: { gwp: 1825, fgas: true },
  R410A: { gwp: 2088, fgas: true },
  R422D: { gwp: 2729, fgas: true },
  R437A: { gwp: 1805, fgas: true },
  R448A: { gwp: 1387, fgas: true },
  R449A: { gwp: 1397, fgas: true },
  R450A: { gwp: 605, fgas: true },
  R452A: { gwp: 2140, fgas: true },
  R452B: { gwp: 698, fgas: true },
  R454B: { gwp: 466, fgas: true },
  R454C: { gwp: 148, fgas: true },
  R455A: { gwp: 148, fgas: true },
  R507A: { gwp: 3985, fgas: true },
  R513A: { gwp: 631, fgas: true },
  R23: { gwp: 14800, fgas: true },
  R1234yf: { gwp: 4, fgas: true, anhang2: true },
  R1234ze: { gwp: 7, fgas: true, anhang2: true },
  R1233zd: { gwp: 4, fgas: true, anhang2: true },
  R1336mzz: { gwp: 2, fgas: true, anhang2: true },
  R290: { gwp: 3, fgas: false },
  R600a: { gwp: 3, fgas: false },
  R1270: { gwp: 2, fgas: false },
  R744: { gwp: 1, fgas: false },
  R717: { gwp: 0, fgas: false },
};

export type PruefErgebnis = {
  gwp: number | null;
  co2eTonnen: number | null;
  intervallMonate: number | null; // null = keine Pflicht bzw. nicht berechenbar
  hinweis: string;
};

export function co2eTonnen(kaeltemittel: string | null | undefined, fuellmengeKg: number | null | undefined): number | null {
  if (!kaeltemittel || fuellmengeKg == null) return null;
  const km = KAELTEMITTEL[kaeltemittel];
  if (!km) return null;
  return Math.round(((fuellmengeKg * km.gwp) / 1000) * 100) / 100;
}

export function pruefIntervall(a: {
  kaeltemittel?: string | null;
  fuellmengeKg?: number | null;
  hermetisch?: boolean;
  leckageerkennung?: boolean;
}): PruefErgebnis {
  if (!a.kaeltemittel) return { gwp: null, co2eTonnen: null, intervallMonate: null, hinweis: "Kältemittel fehlt" };
  const km = KAELTEMITTEL[a.kaeltemittel];
  if (!km) return { gwp: null, co2eTonnen: null, intervallMonate: null, hinweis: "Kältemittel unbekannt – Intervall bitte manuell prüfen" };
  if (!km.fgas) return { gwp: km.gwp, co2eTonnen: co2eTonnen(a.kaeltemittel, a.fuellmengeKg), intervallMonate: null, hinweis: "Natürliches Kältemittel – keine Dichtheitsprüfpflicht nach F-Gas-VO" };
  if (a.fuellmengeKg == null) return { gwp: km.gwp, co2eTonnen: null, intervallMonate: null, hinweis: "Füllmenge fehlt" };

  const t = co2eTonnen(a.kaeltemittel, a.fuellmengeKg)!;
  const lds = !!a.leckageerkennung;

  if (km.anhang2) {
    // Art. 5 Abs. 1 und 6: HFO ab 1 kg, Stufen 10 kg und 100 kg; hermetisch erst ab 2 kg
    const kg = a.fuellmengeKg;
    const grenzeKg = a.hermetisch ? 2 : 1;
    if (kg < grenzeKg) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: null, hinweis: `Unter ${grenzeKg} kg (Anhang II) – keine Prüfpflicht` };
    if (kg < 10) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: lds ? 24 : 12, hinweis: lds ? "Alle 24 Monate (mit Leckage-Erkennung)" : "Alle 12 Monate (Anhang II, ab 1 kg)" };
    if (kg < 100) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: lds ? 12 : 6, hinweis: lds ? "Alle 12 Monate (mit Leckage-Erkennung)" : "Alle 6 Monate (Anhang II, 10–100 kg)" };
    return { gwp: km.gwp, co2eTonnen: t, intervallMonate: lds ? 6 : 3, hinweis: lds ? "Alle 6 Monate (mit Leckage-Erkennung)" : "Alle 3 Monate (Anhang II, ab 100 kg)" };
  }
  const grenze = a.hermetisch ? 10 : 5;

  if (t < grenze) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: null, hinweis: `Unter ${grenze} t CO₂-Äquivalent – keine Prüfpflicht` };
  if (t < 50) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: lds ? 24 : 12, hinweis: lds ? "Alle 24 Monate (mit Leckage-Erkennung)" : "Alle 12 Monate" };
  if (t < 500) return { gwp: km.gwp, co2eTonnen: t, intervallMonate: lds ? 12 : 6, hinweis: lds ? "Alle 12 Monate (mit Leckage-Erkennung)" : "Alle 6 Monate" };
  return {
    gwp: km.gwp,
    co2eTonnen: t,
    intervallMonate: lds ? 6 : 3,
    hinweis: lds ? "Alle 6 Monate (mit Leckage-Erkennung)" : "Alle 3 Monate – Leckage-Erkennungssystem ist ab 500 t Pflicht!",
  };
}

export function addMonate(d: Date, monate: number): Date {
  const r = new Date(d);
  r.setMonth(r.getMonth() + monate);
  return r;
}

/** Nächstes Datum = letzte Prüfung (oder Inbetriebnahme) + Intervall. */
export function naechsterTermin(letzte: Date | null | undefined, inbetriebnahme: Date | null | undefined, intervallMonate: number | null): Date | null {
  if (!intervallMonate) return null;
  const basis = letzte ?? inbetriebnahme;
  if (!basis) return null;
  return addMonate(basis, intervallMonate);
}

export type Status = "ueberfaellig" | "bald" | "ok" | "keine";

export function terminStatus(termin: Date | null, heute = new Date(), vorlaufTage = 30): Status {
  if (!termin) return "keine";
  const diff = (termin.getTime() - heute.getTime()) / 86_400_000;
  if (diff < 0) return "ueberfaellig";
  if (diff <= vorlaufTage) return "bald";
  return "ok";
}
