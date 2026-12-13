import "server-only";
import { freigabePruefen } from "./datenschutz/dienste";
import { externAbruf } from "./abruf";
// Schnittstelle zu Lexware Office (Public API, https://developers.lexware.io/docs/).
// API-Schlüssel: In Lexware Office unter Einstellungen → Erweiterungen → Public API erzeugen → LEXWARE_API_KEY in .env.
//
// Was übertragen wird:
//  • Kunden → Kontakte (Rolle Kunde)
//  • Ausgangsrechnungen (fertige PDFs mit unserer Rechnungsnummer) → Belege
//  • Eingangsrechnungen (hochgeladene Belege) → Belege
//  • Zahlungsabgleich: in Lexware als bezahlt markierte Rechnungen → im CRM „bezahlt“
// Rechnungen werden bewusst als PDF übertragen (nicht neu in Lexware erstellt), damit es nur EINEN Nummernkreis gibt (GoBD).
import { db } from "./db";
import { decrypt } from "./crypto";
import { belegPdf } from "./beleg-pdf";
import { firmendaten } from "./einstellungen";
import { abzugNetto } from "./belege";
import { dateiLesen, mimeVon } from "./dateien";
import { kundenName } from "./format";

const BASIS = process.env.LEXWARE_API_URL || "https://api.lexware.io";
export const lexwareAktiv = () => Boolean(process.env.LEXWARE_API_KEY);

let letzter = 0;
/** Max. 2 Anfragen pro Sekunde (Vorgabe von Lexware) + Wiederholen bei 429. */
async function anfrage(pfad: string, init: RequestInit = {}, versuch = 0): Promise<Response> {
  await freigabePruefen("lexware"); // Datenschutz: nur mit Freigabe
  const warten = letzter + 550 - Date.now();
  if (warten > 0) await new Promise((r) => setTimeout(r, warten));
  letzter = Date.now();
  const r = await externAbruf(`${BASIS}${pfad}`, { ...init, headers: { Authorization: `Bearer ${process.env.LEXWARE_API_KEY}`, Accept: "application/json", ...(init.headers ?? {}) } }, 60_000);
  if (r.status === 429 && versuch < 4) {
    await new Promise((res) => setTimeout(res, 1000 * (versuch + 1)));
    return anfrage(pfad, init, versuch + 1);
  }
  if (r.status === 401) throw new Error("Lexware: API-Schlüssel ungültig oder abgelaufen.");
  return r;
}

async function json<T>(pfad: string, init: RequestInit = {}): Promise<T> {
  const r = await anfrage(pfad, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`Lexware ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as T;
}

export async function verbindungTesten(): Promise<string> {
  const p = await json<{ companyName?: string; organizationId?: string }>("/v1/profile");
  return p.companyName ?? p.organizationId ?? "verbunden";
}

/** Kunde als Kontakt anlegen (falls noch nicht vorhanden). */
export async function kundeUebertragen(kundeId: string): Promise<string> {
  const k = await db.kunde.findUnique({ where: { id: kundeId } });
  if (!k) throw new Error("Kunde nicht gefunden");
  if (k.lexwareId) return k.lexwareId;
  const email = decrypt(k.email), tel = decrypt(k.telefon) ?? decrypt(k.mobil);
  const kontakt = {
    version: 0,
    roles: { customer: {} },
    ...(k.typ === "GEWERBE" && k.firma
      ? { company: { name: k.firma, ...(k.nachname ? { contactPersons: [{ salutation: k.anrede ?? undefined, firstName: k.vorname ?? undefined, lastName: k.nachname, primary: true }] } : {}) } }
      : { person: { salutation: k.anrede ?? undefined, firstName: k.vorname ?? undefined, lastName: k.nachname ?? kundenName(k) } }),
    ...(k.strasse || k.ort ? { addresses: { billing: [{ street: k.strasse ?? undefined, zip: k.plz ?? undefined, city: k.ort ?? undefined, countryCode: "DE" }] } } : {}),
    ...(email ? { emailAddresses: { business: [email] } } : {}),
    ...(tel ? { phoneNumbers: { business: [tel] } } : {}),
    note: `CRM-Kundennummer ${k.kundennummer}`,
  };
  const r = await json<{ id: string }>("/v1/contacts", { method: "POST", body: JSON.stringify(kontakt) });
  await db.kunde.update({ where: { id: kundeId }, data: { lexwareId: r.id } });
  return r.id;
}

async function dateiHochladen(inhalt: Buffer, name: string, typ: string): Promise<string> {
  const fd = new FormData();
  fd.append("file", new Blob([new Uint8Array(inhalt)], { type: typ }), name);
  fd.append("type", "voucher");
  const r = await anfrage("/v1/files", { method: "POST", body: fd });
  if (!r.ok) throw new Error(`Lexware Datei ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return ((await r.json()) as { id: string }).id;
}

/** Alle noch nicht übertragenen Kunden, fertigen Rechnungen und Eingangsrechnungen senden. */
export async function allesUebertragen(): Promise<{ kunden: number; rechnungen: number; ausgaben: number; fehler: string[] }> {
  const fehler: string[] = [];
  let kunden = 0, rechnungen = 0, ausgaben = 0;
  const firma = await firmendaten();
  const belege = await db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: { in: ["OFFEN", "BEZAHLT"] }, lexwareFileId: null, nummer: { not: null } }, include: { positionen: true, kunde: true, projekt: true, vorlage: true }, orderBy: { nummer: "asc" }, take: 100 });
  for (const kid of [...new Set(belege.map((b) => b.kundeId))]) {
    try { const k = await db.kunde.findUnique({ where: { id: kid }, select: { lexwareId: true } }); if (!k?.lexwareId) { await kundeUebertragen(kid); kunden++; } } catch (e) { fehler.push(`Kunde: ${(e as Error).message}`); }
  }
  for (const b of belege) {
    try {
      const pdf = await belegPdf(b, firma, await abzugNetto(b));
      const id = await dateiHochladen(pdf, `${b.nummer} ${kundenName(b.kunde)}.pdf`, "application/pdf");
      await db.beleg.update({ where: { id: b.id }, data: { lexwareFileId: id } });
      rechnungen++;
    } catch (e) { fehler.push(`${b.nummer}: ${(e as Error).message}`); }
  }
  for (const a of await db.ausgabe.findMany({ where: { lexwareFileId: null, datei: { not: null } }, orderBy: { datum: "asc" }, take: 100 })) {
    try {
      const inhalt = await dateiLesen(a.datei!);
      if (!inhalt) continue;
      const id = await dateiHochladen(inhalt, `${a.datum.toISOString().slice(0, 10)} ${a.lieferant}.${a.datei!.split(".").pop()}`, mimeVon(a.datei!));
      await db.ausgabe.update({ where: { id: a.id }, data: { lexwareFileId: id, exportiertAm: new Date() } });
      ausgaben++;
    } catch (e) { fehler.push(`Ausgabe ${a.lieferant}: ${(e as Error).message}`); }
  }
  return { kunden, rechnungen, ausgaben, fehler };
}

type Voucher = { voucherNumber: string; voucherStatus: string; voucherType: string; updatedDate?: string };

/** In Lexware bezahlte Ausgangsrechnungen im CRM als bezahlt markieren (Abgleich über die Rechnungsnummer). */
export async function zahlungenAbgleichen(): Promise<number> {
  const offen = await db.beleg.findMany({ where: { status: "OFFEN", art: { not: "ANGEBOT" }, nummer: { not: null } }, select: { id: true, nummer: true } });
  if (!offen.length) return 0;
  const nachNummer = new Map(offen.map((b) => [b.nummer!, b.id]));
  let markiert = 0;
  for (let seite = 0; seite < 20; seite++) {
    const r = await json<{ content: Voucher[]; last: boolean }>(`/v1/voucherlist?voucherType=salesinvoice,invoice&voucherStatus=paid&size=250&page=${seite}`);
    for (const v of r.content) {
      const id = nachNummer.get(v.voucherNumber);
      if (!id) continue;
      await db.beleg.update({ where: { id }, data: { status: "BEZAHLT", bezahltAm: v.updatedDate ? new Date(v.updatedDate) : new Date() } });
      nachNummer.delete(v.voucherNumber);
      markiert++;
    }
    if (r.last || !nachNummer.size) break;
  }
  return markiert;
}
