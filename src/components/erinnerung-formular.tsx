"use client";
import { useState } from "react";
import { mailtoLink } from "@/lib/erinnerung";

type Empfaenger = { label: string; email: string; anrede: string | null };

export function ErinnerungFormular({
  empfaenger, betreff: startBetreff, texte, vermerken, zurueck,
}: {
  empfaenger: Empfaenger[];
  betreff: string;
  texte: Record<string, string>; // Text je Empfänger-E-Mail (Anrede passt sich an)
  vermerken: () => Promise<void>;
  zurueck: string;
}) {
  const [an, setAn] = useState(empfaenger[0]?.email ?? "");
  const [betreff, setBetreff] = useState(startBetreff);
  const [text, setText] = useState(texte[empfaenger[0]?.email ?? ""] ?? texte[""] ?? "");
  const [geoeffnet, setGeoeffnet] = useState(false);
  const [kopiert, setKopiert] = useState(false);

  return (
    <div className="space-y-4">
      <div className="karte space-y-4">
        <label className="block">
          <span className="label">An</span>
          {empfaenger.length > 1 ? (
            <select className="feld" value={an} onChange={(e) => { setAn(e.target.value); setText(texte[e.target.value] ?? text); }}>
              {empfaenger.map((e) => <option key={e.email} value={e.email}>{e.label} – {e.email}</option>)}
            </select>
          ) : (
            <input className="feld" type="email" value={an} onChange={(e) => setAn(e.target.value)} placeholder="E-Mail des Kunden" />
          )}
        </label>
        <label className="block">
          <span className="label">Betreff</span>
          <input className="feld" value={betreff} onChange={(e) => setBetreff(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Text (kann geändert werden)</span>
          <textarea className="feld font-[inherit]" rows={14} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>

      {geoeffnet ? (
        <div className="karte space-y-3 border-emerald-200 bg-emerald-50">
          <p>Die E-Mail ist in deinem Mailprogramm geöffnet. Hast du sie abgeschickt?</p>
          <div className="flex flex-wrap gap-2">
            <form action={vermerken}><button className="btn-primaer">Ja, als erinnert vermerken</button></form>
            <a href={zurueck} className="btn-zweit">Nein, zurück</a>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <a
            href={an ? mailtoLink(an, betreff, text) : undefined}
            onClick={(e) => { if (!an) { e.preventDefault(); alert("Bitte eine E-Mail-Adresse eintragen."); return; } setGeoeffnet(true); }}
            className={`btn-primaer ${an ? "" : "opacity-50"}`}
          >
            ✉ In Outlook öffnen
          </a>
          <button
            type="button"
            className="btn-zweit"
            onClick={async () => { await navigator.clipboard.writeText(`${betreff}\n\n${text}`); setKopiert(true); }}
          >
            {kopiert ? "✓ Kopiert" : "Text kopieren"}
          </button>
          <a href={zurueck} className="btn-zweit">Abbrechen</a>
        </div>
      )}
    </div>
  );
}
