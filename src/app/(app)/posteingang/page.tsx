import { redirect } from "next/navigation";
// Alte Adresse (vor CRM 2.0): Der Posteingang ist jetzt der Bereich "Anfragen".
export default async function AlterPosteingang({ searchParams }: { searchParams: Promise<{ alle?: string; quelle?: string }> }) {
  const { alle, quelle } = await searchParams;
  const q = new URLSearchParams();
  if (alle) q.set("status", "alle");
  if (quelle && ["EMAIL", "THREEMA", "WHATSAPP", "TELEFON", "MANUELL", "WEBSEITE"].includes(quelle)) q.set("quelle", quelle);
  redirect(q.size ? `/anfragen?${q}` : "/anfragen");
}
