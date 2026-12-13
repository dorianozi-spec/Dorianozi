import type { Benutzer } from "@prisma/client";

// Feldrechte (Abschnitt 5 der Produktionsfreigabe): Einkaufspreise, Lieferantenpreise, Margen und die
// interne Kalkulation sieht nur, wer ausdrücklich berechtigt ist. Der Chef immer, Büro-Konten nur mit
// Häkchen unter Sicherheit › Benutzer & Rollen, Monteure nie.
// Wird serverseitig ausgewertet: Ohne Recht verlassen diese Werte den Server gar nicht erst
// (nicht nur ausgeblendet), und beim Speichern bleiben vorhandene Einkaufspreise unverändert.
export function darfEinkauf(b: Pick<Benutzer, "rolle" | "darfEinkaufspreise">): boolean {
  return b.rolle === "ADMIN" || (b.rolle === "BUERO" && b.darfEinkaufspreise === true);
}
