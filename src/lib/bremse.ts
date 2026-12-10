// Login-Bremse pro Absender (Internetanschluss / IP-Adresse).
// Nach zu vielen Fehlversuchen von einem Anschluss werden weitere Versuche eine Weile abgewiesen,
// noch bevor das (rechenintensive) Passwort geprüft wird. Ergänzt die Kontosperre
// (5 Fehlversuche → 15 Minuten), die nur ein einzelnes Konto schützt: Ohne Bremse konnte ein
// Angreifer im Lasttest vom 10.12.2026 über 120 Rateversuche pro Sekunde abschicken.
// Nur im Arbeitsspeicher: nach einem Neustart der App beginnt die Zählung neu.
// Bewusst ohne Datenbank und ohne "server-only", damit es sich testen lässt (tests/bremse.test.ts).

export const LOGIN_MAX_JE_IP = 20; // Fehlversuche je Anschluss …
export const LOGIN_FENSTER_MINUTEN = 15; // … innerhalb dieser Zeit

export function fehlversuchBremse(max: number, fensterMs: number, jetzt: () => number = Date.now) {
  const versuche = new Map<string, number[]>();
  const aktuell = (ip: string) => {
    const t = jetzt();
    const liste = (versuche.get(ip) ?? []).filter((x) => x > t - fensterMs);
    if (liste.length) versuche.set(ip, liste);
    else versuche.delete(ip);
    return liste;
  };
  return {
    /** true = dieser Anschluss hat zu viele Fehlversuche und wird gerade abgewiesen */
    gesperrt: (ip: string) => aktuell(ip).length >= max,
    /** Einen Fehlversuch für diesen Anschluss zählen */
    fehlversuch: (ip: string) => {
      const liste = aktuell(ip);
      liste.push(jetzt());
      versuche.set(ip, liste);
      if (versuche.size > 10_000) versuche.clear(); // Schutz vor vollem Arbeitsspeicher bei sehr vielen Absendern
    },
  };
}

/** Absender aus dem Kopf X-Forwarded-For (setzt Caddy; gefälschte Werte von außen ersetzt Caddy). */
export const ipAusKopf = (xff: string | null | undefined) => (xff ?? "").split(",")[0].trim() || "unbekannt";
