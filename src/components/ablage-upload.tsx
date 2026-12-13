"use client";
// Drag & Drop-Feld für die Auftragsakte. Lädt Dateien nacheinander hoch und aktualisiert danach die Seite.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Zeichen } from "./symbole";

type Status = { name: string; zustand: "warten" | "laeuft" | "ok" | "fehler"; info?: string };

export function AblageUpload({ projektId }: { projektId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [ueber, setUeber] = useState(false);
  const [liste, setListe] = useState<Status[]>([]);

  async function hochladen(dateien: File[]) {
    if (!dateien.length) return;
    const start = liste.length;
    setListe((l) => [...l, ...dateien.map((d) => ({ name: d.name, zustand: "warten" as const }))]);
    for (let i = 0; i < dateien.length; i++) {
      const setze = (s: Partial<Status>) => setListe((l) => l.map((x, j) => (j === start + i ? { ...x, ...s } : x)));
      setze({ zustand: "laeuft" });
      const fd = new FormData();
      fd.append("datei", dateien[i]);
      try {
        const r = await fetch(`/api/projekte/${projektId}/dateien`, { method: "POST", body: fd });
        const j = await r.json().catch(() => ({}));
        if (r.ok) setze({ zustand: "ok", info: j.anhaenge ? `+ ${j.anhaenge} Anhang/Anhänge` : undefined });
        else setze({ zustand: "fehler", info: j.fehler ?? `Fehler ${r.status}` });
      } catch {
        setze({ zustand: "fehler", info: "Keine Verbindung" });
      }
    }
    router.refresh();
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setUeber(true); }}
        onDragLeave={() => setUeber(false)}
        onDrop={(e) => { e.preventDefault(); setUeber(false); hochladen([...e.dataTransfer.files]); }}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${ueber ? "border-oz-500 bg-oz-50" : "border-slate-300 hover:border-oz-300 hover:bg-slate-50"}`}
      >
        <Zeichen name="anfragen" className="mx-auto h-8 w-8 text-slate-500" />
        <div className="mt-1 font-medium">E-Mails und Dateien hierher ziehen</div>
        <div className="text-sm text-slate-500">oder klicken zum Auswählen · E-Mails (.eml, .msg), PDF, Fotos, Word, Excel · max. 25 MB</div>
        <div className="mt-1 text-xs text-slate-500">Tipp Outlook: E-Mail zuerst auf den Desktop ziehen, dann hierher.</div>
      </div>
      <input ref={input} type="file" multiple hidden onChange={(e) => { hochladen([...(e.target.files ?? [])]); e.target.value = ""; }} />
      {liste.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {liste.map((x, i) => (
            <li key={i} className="flex items-center gap-2">
              <span>{x.zustand === "ok" ? "✓" : x.zustand === "fehler" ? "✕" : x.zustand === "laeuft" ? "⏳" : "·"}</span>
              <span className="truncate">{x.name}</span>
              {x.info && <span className={x.zustand === "fehler" ? "text-red-600" : "text-slate-500"}>{x.info}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
