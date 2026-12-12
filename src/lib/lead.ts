import "server-only";
// Anfragen von der Webseite ("Leads"): Kontaktformular → Posteingang.
// Zwei Wege: 1) Link/Knopf auf der Webseite zu https://crm.oz-kaelte.de/anfrage (fertiges Formular)
//            2) vorhandenes Formular der Webseite schickt an https://crm.oz-kaelte.de/api/lead
// Schutz gegen Spam: unsichtbares Honigtopf-Feld, Mindest-Ausfüllzeit, Begrenzung je IP.
import { nachrichtAblegen, type Lead } from "./eingang";
import { begrenzer } from "./webseite";
import { feld, leadPruefen } from "./lead-pruefen";

export { ANLIEGEN } from "./lead-pruefen";

const zuViele = begrenzer(5); // max. 5 Anfragen pro Stunde und IP

/** Nimmt Formulardaten (beliebige gängige Feldnamen) an. Ergebnis: ok, oder Fehlermeldung. Spam wird still verworfen. */
export async function leadAnnehmen(roh: Record<string, unknown>, ip: string): Promise<{ ok: true } | { fehler: string; gesperrt?: true }> {
  // Honigtopf: Feld "website" ist für Menschen unsichtbar – Bots füllen es aus
  if (feld(roh.website) || feld(roh.homepage)) return { ok: true };
  const start = Number(roh._t);
  if (Number.isFinite(start) && start > 0 && Date.now() - start < 3000) return { ok: true };
  if (zuViele(ip)) return { fehler: "Zu viele Anfragen. Bitte später erneut versuchen oder anrufen.", gesperrt: true };

  const geprueft = leadPruefen(roh);
  if ("fehler" in geprueft) return geprueft;
  const { lead, nachricht, anzeige } = geprueft;
  const { email, telefon } = lead;
  const text = [
    nachricht ?? "(keine Nachricht)",
    "",
    "— Kontaktdaten —",
    anzeige,
    [lead.strasse, [lead.plz, lead.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "),
    email && `E-Mail: ${email}`,
    telefon && `Telefon: ${telefon}`,
    lead.rueckrufZeit && `Erreichbar: ${lead.rueckrufZeit}`,
  ].filter(Boolean).join("\n");
  await nachrichtAblegen({ quelle: "WEBSEITE", von: anzeige, kontakt: email ?? telefon, betreff: `Webseiten-Anfrage${lead.anliegen ? `: ${lead.anliegen}` : ""}`, text, lead });
  return { ok: true };
}
