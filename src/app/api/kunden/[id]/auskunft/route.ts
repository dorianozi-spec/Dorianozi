// DSGVO Art. 15: Auskunft über alle zu einem Kunden gespeicherten Daten.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSitzung } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { protokoll } from "@/lib/protokoll";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSitzung();
  if (!s || !s.zweiFaktorOk || s.benutzer.rolle !== "ADMIN") return new NextResponse("Kein Zugriff", { status: 403 });
  const { id } = await params;
  const roh = await db.kunde.findUnique({ where: { id }, include: { ansprechpartner: true, standorte: { include: { anlagen: true } } } });
  if (!roh) return new NextResponse("Nicht gefunden", { status: 404 });

  const daten = {
    erstelltAm: new Date().toISOString(),
    hinweis: "Datenauskunft nach Art. 15 DSGVO – OZ Kälte & Klimatechnik GmbH",
    kunde: {
      ...decryptFields(roh, VERSCHLUESSELT.kunde),
      ansprechpartner: roh.ansprechpartner.map((a) => decryptFields(a, VERSCHLUESSELT.ansprechpartner)),
      standorte: roh.standorte.map((st) => ({
        ...decryptFields(st, VERSCHLUESSELT.standort),
        anlagen: st.anlagen.map((a) => decryptFields(a, VERSCHLUESSELT.anlage)),
      })),
    },
  };
  await protokoll(s.benutzer.id, "Datenauskunft erstellt", "Kunde", id);
  return new NextResponse(JSON.stringify(daten, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="Datenauskunft_Kunde_${roh.kundennummer}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
