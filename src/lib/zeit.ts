// Stempeluhr: Rechnen mit Arbeitszeit und Pausen. Reine Funktionen (ohne Datenbank), damit sie testbar sind.

export type ZeitStueck = { beginn: Date; ende: Date | null; pauseMin: number; pauseSeit?: Date | null };

const MIN = 60_000;

/** Pause in Minuten, inklusive einer gerade laufenden Pause. */
export function pauseMinuten(z: ZeitStueck, jetzt = new Date()) {
  const laufend = z.pauseSeit && !z.ende ? Math.max(0, Math.floor((jetzt.getTime() - z.pauseSeit.getTime()) / MIN)) : 0;
  return z.pauseMin + laufend;
}

/** Netto-Arbeitszeit in Minuten (Dauer minus Pausen). Läuft eine Pause, steht die Uhr. */
export function nettoMinuten(z: ZeitStueck, jetzt = new Date()) {
  const bis = z.ende ?? (z.pauseSeit ?? jetzt);
  const brutto = Math.floor((bis.getTime() - z.beginn.getTime()) / MIN);
  return Math.max(0, brutto - z.pauseMin);
}

/** Pause am Ende einer laufenden Pause verbuchen: alte Minuten + Dauer seit Pausenbeginn. */
export function pauseAbschliessen(z: { pauseMin: number; pauseSeit: Date | null }, jetzt = new Date()) {
  if (!z.pauseSeit) return z.pauseMin;
  return z.pauseMin + Math.max(0, Math.round((jetzt.getTime() - z.pauseSeit.getTime()) / MIN));
}

/** Pausen zwischen zwei Stempelungen am selben Tag zählen auch als Pause (z. B. Stopp mittags, Start nach dem Essen). */
export function luecken(stuecke: ZeitStueck[]) {
  const s = [...stuecke].filter((z) => z.ende).sort((a, b) => a.beginn.getTime() - b.beginn.getTime());
  let min = 0;
  for (let i = 1; i < s.length; i++) {
    const vorher = s[i - 1].ende!;
    const luecke = Math.floor((s[i].beginn.getTime() - vorher.getTime()) / MIN);
    if (luecke > 0 && luecke <= 180) min += luecke; // längere Lücken sind kein Pausenabschnitt mehr
  }
  return min;
}

export type TagesStand = { arbeitMin: number; pauseMin: number; hinweis: string | null };

/**
 * Tagessumme und Hinweis zur gesetzlichen Pause (ArbZG § 4): mehr als 6 Stunden Arbeit → mindestens 30 Minuten,
 * mehr als 9 Stunden → mindestens 45 Minuten Pause. Pausenabschnitte unter 15 Minuten zählen dafür nicht.
 */
export function tagesStand(stuecke: ZeitStueck[], jetzt = new Date()): TagesStand {
  const arbeitMin = stuecke.reduce((s, z) => s + nettoMinuten(z, jetzt), 0);
  const zaehlbar = stuecke.reduce((s, z) => s + (pauseMinuten(z, jetzt) >= 15 ? pauseMinuten(z, jetzt) : 0), 0) + luecken(stuecke.filter((z) => z.ende));
  const pauseMin = stuecke.reduce((s, z) => s + pauseMinuten(z, jetzt), 0) + luecken(stuecke.filter((z) => z.ende));
  const noetig = arbeitMin > 9 * 60 ? 45 : arbeitMin > 6 * 60 ? 30 : 0;
  const hinweis = noetig > zaehlbar ? `Nach ${noetig === 45 ? "9" : "6"} Stunden Arbeit sind ${noetig} Minuten Pause vorgeschrieben. Bisher: ${zaehlbar} Minuten.` : null;
  return { arbeitMin, pauseMin, hinweis };
}

/** "7:05 h" */
export function minutenText(min: number) {
  const m = Math.max(0, Math.round(min));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`;
}

/** Mitternacht in Berlin für den Tag, in dem d liegt (berücksichtigt Sommer-/Winterzeit). */
export function berlinTagesbeginn(d: Date) {
  const tag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
  const utcMitternacht = new Date(`${tag}T00:00:00Z`);
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(utcMitternacht));
  return new Date(utcMitternacht.getTime() - h * 3600_000);
}
