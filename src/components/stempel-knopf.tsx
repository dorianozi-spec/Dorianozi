"use client";
import { useFormStatus } from "react-dom";

/** Großer Knopf für die Stempeluhr. Sperrt sich während des Speicherns (kein doppeltes Stempeln). */
export function StempelKnopf({ name, value, className, children }: { name?: string; value?: string; className: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending || undefined} className={`${className} disabled:opacity-60`}>
      {children}
    </button>
  );
}
