"use client";
// Fehlerseite außerhalb des CRM-Bereichs (Anmeldung, Anfrageformular): keine technischen Details, nur eine Kennung.
import Link from "next/link";

export default function Fehler({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <div role="alert" className="hinweis-gefahr">
        <div className="font-semibold">Hier ist etwas schiefgelaufen.</div>
        <p className="mt-1 text-sm">Bitte versuchen Sie es noch einmal. Wenn es wieder passiert, nennen Sie dem Chef diese Kennung.</p>
        {error.digest && <p className="mt-2 font-mono text-xs">Kennung: {error.digest}</p>}
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={reset} className="btn-primaer">Noch einmal versuchen</button>
        <Link href="/login" className="btn-zweit">Zur Anmeldung</Link>
      </div>
    </main>
  );
}
