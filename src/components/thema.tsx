"use client";
import { useEffect, useState } from "react";

type Thema = "hell" | "dunkel" | "auto";

/** Vor dem ersten Zeichnen ausführen (im <head>), damit nichts aufblitzt. */
export const THEMA_SKRIPT = `(function(){try{var t=localStorage.getItem("thema")||"auto";var d=t==="dunkel"||(t==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

function anwenden(t: Thema) {
  const dunkel = t === "dunkel" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dunkel);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dunkel ? "#121b2d" : "#0077d6");
}

export function ThemaUmschalter({ kompakt }: { kompakt?: boolean }) {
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
  const optionen: [Thema, string, string][] = [["hell", "☀", "Hell"], ["dunkel", "🌙", "Dunkel"], ["auto", "🖥", "Auto"]];
  return (
    <div role="radiogroup" aria-label="Darstellung" className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
      {optionen.map(([t, i, text]) => (
        <button key={t} type="button" role="radio" aria-checked={thema === t} title={`${text}${t === "auto" ? " (wie das Gerät)" : ""}`} onClick={() => waehle(t)}
          className={`rounded-md px-2 py-1 ${thema === t ? "bg-flaeche font-medium shadow-sm" : "text-slate-500"}`}>
          {i}{!kompakt && <span className="ml-1">{text}</span>}
        </button>
      ))}
    </div>
  );
}
