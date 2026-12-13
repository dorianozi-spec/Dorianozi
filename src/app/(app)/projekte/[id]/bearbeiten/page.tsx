import { notFound, redirect } from "next/navigation";
export default async function AltesProjektBearbeiten({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{1,40}$/i.test(id)) notFound();
  redirect(`/auftraege/${id}/bearbeiten`);
}
