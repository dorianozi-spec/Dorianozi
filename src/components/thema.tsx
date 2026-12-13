"use client";
import { useEffect, useState } from "react";
import { Zeichen, type ZeichenName } from "./symbole";

type Thema = "hell" | "dunkel" | "auto";

/** Vor dem ersten Zeichnen ausführen (im <head>), damit nichts aufblitzt. */
export const THEMA_SKRIPT = `(function(){try{var t=localStorage.getItem("thema")||"auto";var d=t==="dunkel"||(t==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

function anwenden(t: Thema) {
  const dunkel = t === "dunkel" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dunkel);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dunkel ? "#070d17" : "#0b2a45");
}

/** Hell / Dunkel / wie das Gerät. "dunkel" = auf dunklem Grund (Seitenleiste). */
export function ThemaUmschalter({ kompakt, dunkel }: { kompakt?: boolean; dunkel?: boolean }) {
  const [thema, setThema] = useState<Thema>("auto");
  useEffect(() => {
    const t = (localStorage.getItem("thema") as Thema) || "auto";
    setThema(t);
    anwenden(t);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const neu = () => anwenden((localStorage.getItem("thema") as Thema) || "auto");
    mq.addEventListener("change", neu);
    return () => mq.removeEventListener("change", neu);
  }, []);
  const waehle = (t: Thema) => { localStorage.setItem("thema", t); setThema(t); anwenden(t); };
  const optionen: [Thema, ZeichenName, string][] = [["hell", "sonne", "Hell"], ["dunkel", "mond", "Dunkel"], ["auto", "bildschirm", "Wie Gerät"]];
  return (
    <div role="radiogroup" aria-label="Darstellung" className={`inline-flex rounded-md p-0.5 text-xs ${dunkel ? "bg-white/10" : "bg-slate-100"}`}>
      {optionen.map(([t, z, text]) => (
        <button key={t} type="button" role="radio" aria-checked={thema === t} aria-label={text} title={text} onClick={() => waehle(t)}
          className={`inline-flex min-h-7 items-center gap-1 rounded px-2 ${thema === t ? (dunkel ? "bg-white/20 text-white" : "bg-flaeche font-semibold text-slate-900") : dunkel ? "text-white/70 hover:text-white" : "text-slate-600"}`}>
          <Zeichen name={z} className="h-4 w-4" />{!kompakt && <span>{text}</span>}
        </button>
      ))}
    </div>
  );
}
