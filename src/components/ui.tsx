import Link from "next/link";
import type { Status } from "@/lib/fgas";

export function Kopf({ titel, unter, children }: { titel: string; unter?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{titel}</h1>
        {unter && <div className="mt-1 text-slate-500">{unter}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Zurueck({ href, text }: { href: string; text: string }) {
  return (
    <Link href={href} className="mb-3 inline-block text-sm text-oz-600 hover:underline">
      ← {text}
    </Link>
  );
}

const STATUS_STIL: Record<Status, string> = {
  ueberfaellig: "bg-red-100 text-red-800",
  bald: "bg-amber-100 text-amber-800",
  ok: "bg-emerald-100 text-emerald-800",
  keine: "bg-slate-100 text-slate-600",
};
const STATUS_TEXT: Record<Status, string> = { ueberfaellig: "Überfällig", bald: "Bald fällig", ok: "OK", keine: "–" };

export function StatusPunkt({ status, text }: { status: Status; text?: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STIL[status]}`}>{text ?? STATUS_TEXT[status]}</span>;
}

export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 whitespace-pre-line">{children || "–"}</div>
    </div>
  );
}

export function Leer({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">{children}</div>;
}
