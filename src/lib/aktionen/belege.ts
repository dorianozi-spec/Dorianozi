"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { kundeAusKontakt } from "@/lib/eingang";
import { requireBenutzer, DARF_BEARBEITEN, NUR_ADMIN } from "@/lib/auth";
import { datum, text, zahl } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { darfEinkauf } from "@/lib/rechte";
import { anfragenNachAuftrag } from "@/lib/anfragen-sync";
import { firmendaten, schreib, kalkulationsBasis } from "@/lib/einstellungen";
import { abzugNetto } from "@/lib/belege";
import { ladeProtokoll } from "@/lib/protokoll-laden";
import { DEFINITIONEN, nummerText } from "@/lib/protokolle";
import { belegSummen, positionenAusProtokoll, rund, BELEG_KUERZEL, BELEG_TEXT, FIRMA_STANDARD, STUNDENSATZ_STANDARD, type Position, type Firmendaten } from "@/lib/kalkulation";
import type { FormZustand } from "@/components/formular";
import type { BelegArt, BelegStatus } from "@prisma/client";

const TAG = 86400_000;
const ARTEN: BelegArt[] = ["ANGEBOT", "RECHNUNG", "ABSCHLAG", "SCHLUSS"];

const abzugFuer = abzugNetto;

/** Neuer Entwurf. Aus einer Vorlage (Angebot) werden Positionen übernommen. */
/** Neuer Kunde direkt aus dem Angebots-/Rechnungsformular. Gleicher Name + PLZ (oder E-Mail) → bestehenden Kunden nehmen. */
async function kundeAusFormular(fd: FormData, benutzerId: string): Promise<string | null> {
  const g = (k: string) => text(fd, `neu_${k}`) ?? undefined;
  const typ = g("typ") === "GEWERBE" ? "GEWERBE" : "PRIVAT";
  const firma = typ === "GEWERBE" ? g("firma") : undefined;
  const nachname = g("nachname");
  if (!firma && !nachname) return null;
  const vorhanden = await db.kunde.findFirst({
    where: { ...(firma ? { firma: { equals: firma, mode: "insensitive" as const } } : { nachname: { equals: nachname, mode: "insensitive" as const }, vorname: g("vorname") ? { equals: g("vorname"), mode: "insensitive" as const } : undefined }), ...(g("plz") ? { plz: g("plz") } : {}) },
  });
  if (vorhanden && g("plz")) return vorhanden.id;
  const k = await kundeAusKontakt({ art: typ, firma, vorname: g("vorname"), nachname, strasse: g("strasse"), plz: g("plz"), ort: g("ort"), email: g("email"), telefon: g("telefon") });
  const anrede = g("anrede");
  if (anrede) await db.kunde.update({ where: { id: k.id }, data: { anrede } });
  if (typ === "GEWERBE" && !nachname) await db.kunde.update({ where: { id: k.id }, data: { nachname: null } });
  await protokoll(benutzerId, "angelegt (aus Angebot/Rechnung)", "Kunde", k.id, `Kd-Nr. ${k.kundennummer}`);
  return k.id;
}

export async function belegNeu(fd: FormData) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const art = String(fd.get("art")) as BelegArt;
  const vorlageId = text(fd, "vorlageId");
  const protokollId = text(fd, "protokollId");
  const prot = protokollId ? await ladeProtokoll(protokollId) : null;
  const vorlage = vorlageId ? await db.beleg.findUnique({ where: { id: vorlageId }, include: { positionen: { orderBy: { reihenfolge: "asc" } } } }) : null;
  let kundeId = vorlage?.kundeId ?? prot?.standort.kundeId ?? text(fd, "kundeId");
  if (!kundeId && fd.get("neuerKunde") === "1") kundeId = await kundeAusFormular(fd, b.id);
  if (!ARTEN.includes(art) || !kundeId) redirect("/belege?fehler=kunde");
  const firma = await firmendaten();
  const heute = new Date();
  const anzahlAbschlaege = vorlage ? await db.beleg.count({ where: { art: "ABSCHLAG", vorlageId: vorlage.id, status: { not: "STORNIERT" } } }) : 0;
  const prozent = zahl(fd, "abschlagProzent") ?? 30;

  let positionen: Omit<Position, "beschreibung">[] & { beschreibung?: string | null }[] = [];
  let betreff = text(fd, "betreff") ?? vorlage?.betreff ?? "";
  if (art === "ABSCHLAG" && vorlage) {
    positionen = [{ art: "PAUSCHAL", bezeichnung: `${anzahlAbschlaege + 1}. Abschlag (${prozent} %) gemäß ${BELEG_TEXT[vorlage.art]} ${vorlage.nummer ?? ""}`.trim(), beschreibung: `Auftragssumme netto ${vorlage.netto.toLocaleString("de-DE", { minimumFractionDigits: 2 })} €`, menge: 1, einheit: "psch.", einzelpreis: rund((vorlage.netto * prozent) / 100) }];
    betreff = `${anzahlAbschlaege + 1}. Abschlagsrechnung – ${vorlage.betreff}`;
  } else if (prot) {
    const [k, katalog] = await Promise.all([kalkulationsBasis(), db.material.findMany({ where: { aktiv: true } })]);
    const def = DEFINITIONEN[prot.typ];
    const nr = nummerText(prot.nummer, prot.datum);
    positionen = positionenAusProtokoll({ titel: def.kurz, nummer: nr, werte: prot.werte as Record<string, unknown>, kaeltemittel: prot.anlage?.kaeltemittel }, katalog, k.satz, k.gespeichert.materialAufschlagProzent);
    betreff = `${def.kurz}${prot.anlage ? ` ${prot.anlage.bezeichnung}` : ""} vom ${prot.datum.toLocaleDateString("de-DE")} (${nr})`;
  } else if (vorlage) {
    positionen = vorlage.positionen.filter((p) => !p.alternativ).map((p) => ({ art: p.art, bezeichnung: p.bezeichnung, beschreibung: p.beschreibung, menge: p.menge, einheit: p.einheit, ekPreis: p.ekPreis, einzelpreis: p.einzelpreis, materialId: p.materialId }));
  }
  const istAngebot = art === "ANGEBOT";
  const neu = await db.beleg.create({
    data: {
      art,
      kundeId: kundeId!,
      projektId: vorlage?.projektId ?? text(fd, "projektId"),
      vorlageId: vorlage?.id ?? null,
      betreff: betreff || (istAngebot ? "Angebot" : "Rechnung"),
      einleitung: istAngebot ? firma.einleitungAngebot : firma.einleitungRechnung,
      schluss: istAngebot ? firma.schlussAngebot : firma.schlussRechnung,
      gueltigBis: istAngebot ? new Date(heute.getTime() + firma.angebotGueltigTage * TAG) : null,
      leistungVon: istAngebot ? null : heute,
      mwstSatz: vorlage?.mwstSatz ?? 19,
      rabattProzent: art === "ABSCHLAG" ? 0 : vorlage?.rabattProzent ?? 0,
      abschlagProzent: art === "ABSCHLAG" ? prozent : null,
      positionen: { create: positionen.map((p, i) => ({ ...p, reihenfolge: i })) },
    },
  });
  const s = belegSummen(positionen as Position[], neu.mwstSatz, neu.rabattProzent, await abzugFuer(neu));
  await db.beleg.update({ where: { id: neu.id }, data: { netto: s.netto, mwst: s.mwst, brutto: s.brutto, lohnBrutto: s.lohnBrutto } });
  if (vorlage && vorlage.art === "ANGEBOT" && vorlage.status === "OFFEN") await db.beleg.update({ where: { id: vorlage.id }, data: { status: "ANGENOMMEN" } });
  if (neu.projektId) {
    const ok = await db.projekt.update({ where: { id: neu.projektId }, data: { status: istAngebot ? "ANGEBOT" : "AUFTRAG" } }).catch(() => null);
    if (ok) await anfragenNachAuftrag(neu.projektId, ok.status, b.id);
  }
  await protokoll(b.id, "angelegt", "Beleg", neu.id, art);
  redirect(`/belege/${neu.id}`);
}

function positionenAus(json: string | null): Position[] {
  try {
    const roh = JSON.parse(json ?? "[]") as Position[];
    return roh
      .filter((p) => p && typeof p.bezeichnung === "string" && p.bezeichnung.trim())
      .slice(0, 300)
      .map((p) => ({
        art: (["MATERIAL", "LOHN", "PAUSCHAL", "TEXT"] as const).includes(p.art) ? p.art : "MATERIAL",
        bezeichnung: p.bezeichnung.trim().slice(0, 300),
        beschreibung: p.beschreibung ? String(p.beschreibung).slice(0, 3000) : null,
        menge: Number.isFinite(+p.menge) ? +p.menge : 1,
        einheit: String(p.einheit || "Stk.").slice(0, 20),
        ekPreis: p.ekPreis === null || p.ekPreis === undefined || !Number.isFinite(+p.ekPreis) ? null : +p.ekPreis,
        einzelpreis: Number.isFinite(+p.einzelpreis) ? +p.einzelpreis : 0,
        alternativ: Boolean(p.alternativ),
        materialId: p.materialId ?? null,
      }));
  } catch {
    return [];
  }
}

async function einkaufspreiseBehalten(belegId: string, positionen: Position[]): Promise<Position[]> {
  const schluessel = (p: { materialId?: string | null; bezeichnung: string }) => `${p.materialId ?? ""}|${p.bezeichnung}`;
  const alt = await db.belegPosition.findMany({ where: { belegId }, select: { materialId: true, bezeichnung: true, ekPreis: true } });
  const altEk = new Map(alt.map((p) => [schluessel(p), p.ekPreis]));
  const ids = [...new Set(positionen.map((p) => p.materialId).filter((x): x is string => !!x))];
  const katalog = new Map((await db.material.findMany({ where: { id: { in: ids } }, select: { id: true, ekPreis: true } })).map((m) => [m.id, m.ekPreis]));
  return positionen.map((p) => ({ ...p, ekPreis: altEk.get(schluessel(p)) ?? (p.materialId ? katalog.get(p.materialId) ?? null : null) }));
}

export async function belegSpeichern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const beleg = await db.beleg.findUnique({ where: { id } });
  if (!beleg) return { fehler: "Beleg nicht gefunden." };
  if (beleg.status !== "ENTWURF") return { fehler: "Festgeschriebene Belege können nicht mehr geändert werden (GoBD). Bitte stornieren und neu erstellen." };
  let positionen = positionenAus(text(fd, "positionen"));
  // Ohne Einkaufspreis-Recht kennt der Browser die EK-Werte nicht: die gespeicherten bleiben erhalten
  // (Zuordnung über Material + Bezeichnung, neue Katalog-Positionen bekommen den EK aus dem Katalog).
  if (!darfEinkauf(b)) positionen = await einkaufspreiseBehalten(id, positionen);
  const mwstSatz = zahl(fd, "mwstSatz") ?? 19;
  const rabattProzent = Math.min(100, Math.max(0, zahl(fd, "rabattProzent") ?? 0));
  const s = belegSummen(positionen, mwstSatz, rabattProzent, await abzugFuer(beleg));
  await db.$transaction([
    db.belegPosition.deleteMany({ where: { belegId: id } }),
    db.beleg.update({
      where: { id },
      data: {
        betreff: text(fd, "betreff") ?? beleg.betreff,
        datum: datum(fd, "datum") ?? beleg.datum,
        leistungVon: datum(fd, "leistungVon"),
        leistungBis: datum(fd, "leistungBis"),
        gueltigBis: datum(fd, "gueltigBis"),
        einleitung: text(fd, "einleitung"),
        schluss: text(fd, "schluss"),
        mwstSatz,
        rabattProzent,
        netto: s.netto, mwst: s.mwst, brutto: s.brutto, lohnBrutto: s.lohnBrutto,
        positionen: { create: positionen.map((p, i) => ({ ...p, reihenfolge: i })) },
      },
    }),
  ]);
  await protokoll(b.id, "geändert", "Beleg", id);
  revalidatePath(`/belege/${id}`);
  return { ok: `Gespeichert · ${s.brutto.toLocaleString("de-DE", { style: "currency", currency: "EUR" })} brutto` };
}

/** Nummer vergeben und festschreiben (danach unveränderbar). */
export async function belegFestschreiben(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const firma = await firmendaten();
  await db.$transaction(async (tx) => {
    const beleg = await tx.beleg.findUniqueOrThrow({ where: { id } });
    if (beleg.status !== "ENTWURF") return;
    const jahr = new Date().getFullYear();
    const prefix = `${BELEG_KUERZEL[beleg.art]}-${jahr}-`;
    const letzte = await tx.beleg.findFirst({ where: { nummer: { startsWith: prefix } }, orderBy: { nummer: "desc" } });
    const nr = (letzte ? parseInt(letzte.nummer!.slice(prefix.length), 10) : 0) + 1;
    const heute = new Date();
    await tx.beleg.update({
      where: { id },
      data: {
        nummer: `${prefix}${String(nr).padStart(4, "0")}`,
        status: "OFFEN",
        datum: heute,
        faelligAm: beleg.art === "ANGEBOT" ? null : new Date(heute.getTime() + firma.zahlungszielTage * TAG),
      },
    });
  });
  await protokoll(b.id, "festgeschrieben", "Beleg", id);
  revalidatePath(`/belege/${id}`);
}

export async function belegStatus(id: string, status: BelegStatus) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const beleg = await db.beleg.findUniqueOrThrow({ where: { id } });
  if (beleg.status === "ENTWURF" && status !== "ENTWURF") return;
  await db.beleg.update({ where: { id }, data: { status, ...(status === "OFFEN" ? { bezahltAm: null, bezahltBetrag: null } : {}) } });
  if (beleg.projektId && status === "ABGELEHNT") { await db.projekt.update({ where: { id: beleg.projektId }, data: { status: "VERLOREN" } }); await anfragenNachAuftrag(beleg.projektId, "VERLOREN", b.id); }
  if (beleg.projektId && status === "ANGENOMMEN") { await db.projekt.update({ where: { id: beleg.projektId }, data: { status: "AUFTRAG" } }); await anfragenNachAuftrag(beleg.projektId, "AUFTRAG", b.id); }
  await protokoll(b.id, `Status ${status}`, "Beleg", id);
  revalidatePath(`/belege/${id}`);
}

export async function belegBezahlt(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const beleg = await db.beleg.findUniqueOrThrow({ where: { id } });
  const betrag = zahl(fd, "betrag") ?? beleg.brutto;
  await db.beleg.update({ where: { id }, data: { status: "BEZAHLT", bezahltAm: datum(fd, "am") ?? new Date(), bezahltBetrag: betrag } });
  if (beleg.projektId && beleg.art !== "ABSCHLAG") await db.projekt.update({ where: { id: beleg.projektId }, data: { status: "ABGERECHNET" } });
  await protokoll(b.id, "bezahlt", "Beleg", id);
  revalidatePath(`/belege/${id}`);
  return { ok: "Zahlung erfasst." };
}

export async function belegMahnen(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  const beleg = await db.beleg.update({ where: { id }, data: { mahnstufe: { increment: 1 } } });
  redirect(`/api/belege/${id}/pdf?mahnung=${beleg.mahnstufe}`);
}

export async function belegKopieren(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const q = await db.beleg.findUniqueOrThrow({ where: { id }, include: { positionen: true } });
  const neu = await db.beleg.create({
    data: {
      art: q.art === "ANGEBOT" ? "ANGEBOT" : "RECHNUNG", kundeId: q.kundeId, projektId: q.projektId, betreff: q.betreff,
      einleitung: q.einleitung, schluss: q.schluss, mwstSatz: q.mwstSatz, rabattProzent: q.rabattProzent,
      netto: q.netto, mwst: q.mwst, brutto: q.brutto, lohnBrutto: q.lohnBrutto,
      positionen: { create: q.positionen.map(({ id: _i, belegId: _b, ...p }) => p) },
    },
  });
  await protokoll(b.id, "kopiert", "Beleg", neu.id, id);
  redirect(`/belege/${neu.id}`);
}

export async function belegLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const beleg = await db.beleg.findUniqueOrThrow({ where: { id } });
  if (beleg.status !== "ENTWURF") redirect(`/belege/${id}`);
  await db.beleg.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Beleg", id);
  redirect("/belege");
}

// ───────── Einstellungen ─────────

export async function firmaSpeichern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const f: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(FIRMA_STANDARD)) f[k] = typeof v === "number" ? (zahl(fd, k) ?? v) : (text(fd, k) ?? "");
  await schreib("firma", f as Firmendaten);
  await protokoll(b.id, "geändert", "Einstellung", "firma");
  revalidatePath("/kalkulation");
  return { ok: "Firmendaten gespeichert – sie erscheinen ab sofort auf Angeboten und Rechnungen." };
}

export async function stundensatzSpeichern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const e: Record<string, number | boolean> = {};
  for (const k of Object.keys(STUNDENSATZ_STANDARD)) e[k] = zahl(fd, k) ?? 0;
  e.fahrzeugeAuto = fd.get("fahrzeugeAuto") === "on";
  e.versicherungenAuto = fd.get("versicherungenAuto") === "on";
  e.verrechnungssatzEigen = zahl(fd, "verrechnungssatzEigen") ?? 0;
  await schreib("stundensatz", e);
  await protokoll(b.id, "geändert", "Einstellung", "stundensatz");
  revalidatePath("/kalkulation");
  return { ok: "Kalkulation gespeichert." };
}

export async function materialPreis(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  // Einkaufspreis nur von Berechtigten änderbar; sonst bleibt der gespeicherte Wert, egal was mitgeschickt wird
  const ek = darfEinkauf(b) ? { ekPreis: zahl(fd, "ekPreis") } : {};
  await db.material.update({ where: { id }, data: { ...ek, vkPreis: zahl(fd, "vkPreis"), artikelNr: text(fd, "artikelNr") } });
  revalidatePath("/material");
  return { ok: "✓" };
}
