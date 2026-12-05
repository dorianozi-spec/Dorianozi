import { STATUS_STIL, STATUS_TEXT } from "@/lib/kalkulation";

export function BelegStatus({ status, ueberfaellig }: { status: string; ueberfaellig?: boolean }) {
  if (ueberfaellig) return <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">Überfällig</span>;
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STIL[status]}`}>{STATUS_TEXT[status]}</span>;
}
