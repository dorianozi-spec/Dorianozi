// Gesetzliche Feiertage in Nordrhein-Westfalen (Firmensitz Castrop-Rauxel), mit Namen für den Wochenkalender.

function ostersonntag(j: number) {
  // Gaußsche Osterformel (Spencer), gültig für den gregorianischen Kalender
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(j, monat - 1, tag);
}

/** Feiertage eines Jahres: Schlüssel "JJJJ-MM-TT" → Name. */
export function feiertageNRW(j: number): Map<string, string> {
  const o = ostersonntag(j), T = 86400_000, iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return new Map([
    [`${j}-01-01`, "Neujahr"],
    [iso(o - 2 * T), "Karfreitag"],
    [iso(o + T), "Ostermontag"],
    [`${j}-05-01`, "Tag der Arbeit"],
    [iso(o + 39 * T), "Christi Himmelfahrt"],
    [iso(o + 50 * T), "Pfingstmontag"],
    [iso(o + 60 * T), "Fronleichnam"],
    [`${j}-10-03`, "Tag der Deutschen Einheit"],
    [`${j}-11-01`, "Allerheiligen"],
    [`${j}-12-25`, "1. Weihnachtstag"],
    [`${j}-12-26`, "2. Weihnachtstag"],
  ]);
}

/** Name des Feiertags an diesem Tag ("JJJJ-MM-TT") oder null. */
export function feiertagAm(tag: string): string | null {
  return feiertageNRW(Number(tag.slice(0, 4))).get(tag) ?? null;
}
