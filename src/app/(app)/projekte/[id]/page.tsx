import { notFound, redirect } from "next/navigation";
// Alte Adresse (vor CRM 2.0) → /auftraege/<id>. Nur gültige IDs, sonst 404 (keine offene Weiterleitung).
export default async function AltesProjekt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{1,40}$/i.test(id)) notFound();
  redirect(`/auftraege/${id}`);
}
