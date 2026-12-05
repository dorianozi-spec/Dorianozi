"use client";
import { useEffect, useState } from "react";

export function Laufzeit({ seit }: { seit: string }) {
  const [jetzt, setJetzt] = useState<number | null>(null);
  useEffect(() => { setJetzt(Date.now()); const t = setInterval(() => setJetzt(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = jetzt ? Math.max(0, Math.floor((jetzt - new Date(seit).getTime()) / 1000)) : 0;
  const hh = String(Math.floor(s / 3600)).padStart(2, "0"), mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0"), ss = String(s % 60).padStart(2, "0");
  return <span className="font-mono tabular-nums">{hh}:{mm}<span className="opacity-60">:{ss}</span></span>;
}
