"use client";
import { useEffect, useRef, useState } from "react";

/** Unterschriftenfeld: mit Finger oder Maus unterschreiben. Ergebnis landet als PNG in einem versteckten Feld. */
export function Unterschrift({ name, label }: { name: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [wert, setWert] = useState("");
  const malt = useRef(false);
  const letzter = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b3550";
  }, []);

  const punkt = (e: React.PointerEvent) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">{label}</span>
        <button
          type="button"
          className="text-sm text-oz-600"
          onClick={() => {
            const c = canvas.current!;
            c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
            setWert("");
          }}
        >
          Löschen
        </button>
      </div>
      <canvas
        ref={canvas}
        width={600}
        height={200}
        className="h-[140px] w-full touch-none rounded-lg border-2 border-dashed border-slate-300 bg-[#fff]"
        onPointerDown={(e) => {
          malt.current = true;
          letzter.current = punkt(e);
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!malt.current || !letzter.current) return;
          const ctx = canvas.current!.getContext("2d")!;
          const p = punkt(e);
          ctx.beginPath();
          ctx.moveTo(letzter.current.x, letzter.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          letzter.current = p;
        }}
        onPointerUp={() => {
          malt.current = false;
          letzter.current = null;
          setWert(canvas.current!.toDataURL("image/png"));
        }}
      />
      <input type="hidden" name={name} value={wert} />
      {!wert && <span className="mt-1 block text-xs text-slate-400">Hier mit dem Finger unterschreiben</span>}
    </div>
  );
}
