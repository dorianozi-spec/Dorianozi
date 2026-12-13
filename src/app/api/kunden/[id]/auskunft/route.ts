// DSGVO Art. 15: alte Adresse. Leitet auf das Datenschutz-Modul weiter: Die vollständige Auskunft gibt es nur noch
// über eine Datenschutz-Anfrage mit geprüfter Identität (Art. 12 Abs. 6 DSGVO), siehe /datenschutz/anfragen.
import { NextResponse } from "next/server";
import { apiBenutzer, NUR_ADMIN } from "@/lib/auth";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await apiBenutzer(NUR_ADMIN);
  if (!b) return new NextResponse("Kein Zugriff", { status: 403 });
  const { id } = await params;
  return new NextResponse(null, { status: 303, headers: { Location: `/datenschutz/person?kunde=${encodeURIComponent(id)}` } });
}
