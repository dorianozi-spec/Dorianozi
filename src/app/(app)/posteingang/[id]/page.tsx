import { notFound, redirect } from "next/navigation";
// Alte Adresse (vor CRM 2.0) → /anfragen/<id>. Nur gültige IDs (keine offene Weiterleitung).
export default async function AlteNachricht({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{1,40}$/i.test(id)) notFound();
  redirect(`/anfragen/${id}`);
}
