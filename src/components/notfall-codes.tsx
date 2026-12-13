"use client";
import { useActionState } from "react";
import type { NotfallZustand } from "@/lib/aktionen/benutzer";

/** Notfall-Codes erzeugen und genau einmal anzeigen (danach stehen nur noch Hashes in der Datenbank). */
export function NotfallCodes({ action, offen }: { action: (z: NotfallZustand) => Promise<NotfallZustand>; offen: number }) {
  const [zustand, ausfuehren, laeuft] = useActionState(action, undefined);
  if (zustand?.codes) {
    return (
      <div role="status" className="space-y-3">
        <div className="hinweis-warnung">
          <b>Jetzt aufschreiben oder ausdrucken.</b> Die Codes werden nur dieses eine Mal angezeigt. Bewahren Sie sie getrennt vom Handy auf
          (z. B. im Tresor oder Passwort-Manager). Jeder Code gilt einmal.
        </div>
        <ol className="grid grid-cols-2 gap-2 font-mono text-lg tracking-wider sm:grid-cols-5">
          {zustand.codes.map((c) => <li key={c} className="rounded-lg bg-slate-100 px-3 py-2 text-center">{c}</li>)}
        </ol>
        <button type="button" onClick={() => window.print()} className="btn-zweit">Drucken</button>
      </div>
    );
  }
  return (
    <form action={ausfuehren} className="space-y-2">
      {zustand?.fehler && <div role="alert" className="hinweis-gefahr">{zustand.fehler}</div>}
      <p className="text-sm text-slate-600">
        {offen > 0 ? `Sie haben noch ${offen} unbenutzte Notfall-Code${offen === 1 ? "" : "s"}. Neue Codes machen alle alten ungültig.` : "Sie haben noch keine Notfall-Codes. Ohne Codes und ohne Passkey hilft bei verlorenem Handy nur noch der Notfallweg über den Server."}
      </p>
      <button className="btn-zweit" disabled={laeuft}>{laeuft ? "Einen Moment …" : offen > 0 ? "Neue Notfall-Codes erzeugen" : "Notfall-Codes erzeugen"}</button>
    </form>
  );
}
