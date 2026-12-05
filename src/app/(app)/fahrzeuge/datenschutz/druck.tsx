"use client";
export function DruckKnopf() {
  return <button type="button" onClick={() => window.print()} className="ml-1 font-medium underline">Jetzt drucken</button>;
}
