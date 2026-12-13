"use client";
// Navigation, die sich erinnert:
//  • Listen merken sich Suche, Filter, Sortierung, Seite und Ansicht (alles steht in der Adresse).
//  • "Zurück zu …" führt genau dorthin zurück, inkl. Scrollposition. War die Liste die vorige Seite,
//    wird der echte Browser-Verlauf benutzt (wie Zurück-Taste / Alt + ←), sonst die gemerkte Adresse.
//  • Nur geprüfte interne Ziele (sicheresZiel), nie dieselbe Seite (keine Schleifen).
//  • Warnung vor dem Verlassen, wenn ein Formular ungespeicherte Änderungen hat.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LISTEN, bereichVon, reiterVon, sicheresZiel } from "@/lib/bereiche";
import { Zeichen } from "./symbole";

const S = {
  liste: (pfad: string) => `oz:liste:${pfad}`,
  scroll: (url: string) => `oz:scroll:${url}`,
  verlauf: "oz:verlauf",
  ziel: "oz:ziel",
};
const lesen = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const schreiben = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* privater Modus */ } };
const loeschen = (k: string) => { try { sessionStorage.removeItem(k); } catch { /* egal */ } };
const jetzt = () => location.pathname + location.search;
const scrollMerken = (url = jetzt()) => schreiben(S.scroll(url), String(Math.round(window.scrollY)));

function verlauf(): { vorher?: string; aktuell?: string } {
  try { return JSON.parse(lesen(S.verlauf) ?? "{}"); } catch { return {}; }
}

/** In das App-Layout eingebunden: merkt Listenzustände und Scrollpositionen, stellt sie nach "Zurück" wieder her. */
export function NavigationsGedaechtnis() {
  const pfad = usePathname();
  const suche = useSearchParams().toString();
  const url = pfad + (suche ? `?${suche}` : "");
  const aktuell = useRef(url);

  useEffect(() => {
    const v = verlauf();
    if (v.aktuell !== url) schreiben(S.verlauf, JSON.stringify({ vorher: v.aktuell, aktuell: url }));
    aktuell.current = url;
    if (LISTEN.has(pfad)) schreiben(S.liste(pfad), url);
    if (lesen(S.ziel) === url) {
      loeschen(S.ziel);
      const y = Number(lesen(S.scroll(url)) ?? 0);
      if (y > 0) {
        let versuche = 0;
        const hin = () => {
          window.scrollTo(0, y);
          if (Math.abs(window.scrollY - y) > 2 && ++versuche < 20) requestAnimationFrame(hin);
        };
        requestAnimationFrame(hin);
      }
    }
  }, [url, pfad]);

  useEffect(() => {
    // Breite Tabellen am Handy: waagerecht scrollbare Bereiche auch per Tastatur erreichbar machen (WCAG 2.1.1)
    const markieren = () => {
      for (const el of document.querySelectorAll<HTMLElement>("#inhalt .overflow-x-auto")) {
        const scrollt = el.scrollWidth > el.clientWidth + 1;
        if (scrollt && !el.hasAttribute("tabindex")) {
          el.tabIndex = 0;
          el.setAttribute("role", "region");
          const titel = el.closest("section")?.querySelector("h2,h3")?.textContent?.trim() || document.querySelector("#inhalt h1")?.textContent?.trim();
          el.setAttribute("aria-label", `${titel ? `${titel}: ` : ""}Tabelle, waagerecht scrollbar`);
          el.dataset.scrollMarke = "1";
        } else if (!scrollt && el.dataset.scrollMarke) {
          el.removeAttribute("tabindex"); el.removeAttribute("role"); el.removeAttribute("aria-label"); delete el.dataset.scrollMarke;
        }
      }
    };
    const t = window.setTimeout(markieren, 50);
    window.addEventListener("resize", markieren);
    return () => { window.clearTimeout(t); window.removeEventListener("resize", markieren); };
  }, [url]);

  useEffect(() => {
    // Scrollposition beim Verlassen merken (Klick auf Link, Suche absenden, Zurück-Taste, Tab schließen)
    const vorKlick = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.("a[href]")) scrollMerken(aktuell.current); };
    const vorAbsenden = () => scrollMerken(aktuell.current);
    const vorZurueck = () => scrollMerken(aktuell.current);
    document.addEventListener("click", vorKlick, true);
    document.addEventListener("submit", vorAbsenden, true);
    window.addEventListener("popstate", vorZurueck, true);
    window.addEventListener("pagehide", vorAbsenden);
    return () => {
      document.removeEventListener("click", vorKlick, true);
      document.removeEventListener("submit", vorAbsenden, true);
      window.removeEventListener("popstate", vorZurueck, true);
      window.removeEventListener("pagehide", vorAbsenden);
    };
  }, []);
  return null;
}

/** Gemerkte Adresse einer Liste (mit Suche/Filter), sonst die Adresse selbst. Immer geprüft. */
function aufloesen(href: string): string {
  const ziel = sicheresZiel(href, "/");
  const [pfad, query] = ziel.split("?");
  if (query || !LISTEN.has(pfad)) return ziel;
  const gemerkt = sicheresZiel(lesen(S.liste(pfad)), ziel);
  return gemerkt.split("?")[0] === pfad ? gemerkt : ziel;
}

type Krume = { href: string; text: string };

/**
 * "← Zurück zu …" plus Brotkrumen-Leiste (Bereich › … › aktuelle Seite).
 * href = übergeordnete Seite, text = deren Name. kette = Zwischenstufen (ohne Bereich), aktuell = Name dieser Seite.
 */
export function Zurueck({ href, text, kette, aktuell }: { href: string; text: string; kette?: Krume[]; aktuell?: string }) {
  const router = useRouter();
  const pfad = usePathname();
  const hrefPfad = sicheresZiel(href, "/").split("?")[0];
  const bereich = bereichVon(hrefPfad) ?? bereichVon(pfad);
  const reiter = bereich && (reiterVon(hrefPfad, bereich.reiter) ?? bereich.reiter[0]);
  const krumen: Krume[] = [];
  if (bereich && reiter) krumen.push({ href: reiter.href, text: bereich.reiter.length > 1 ? reiter.text : bereich.text });
  for (const k of kette ?? [{ href, text }]) if (!krumen.some((x) => x.href === k.href || x.text === k.text)) krumen.push(k);

  // Gemerkte Listen-Adressen erst nach dem Laden einsetzen (sessionStorage gibt es nur im Browser)
  const [gemerkt, setGemerkt] = useState<Record<string, string>>({});
  const schluessel = [href, ...krumen.map((k) => k.href)].join("|");
  useEffect(() => {
    setGemerkt(Object.fromEntries(schluessel.split("|").map((h) => [h, aufloesen(h)])));
  }, [schluessel]);
  const adresse = (h: string) => gemerkt[h] ?? sicheresZiel(h, "/");
  const ziel = adresse(href);

  const klick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (ziel === jetzt()) { router.push(bereich?.reiter[0]?.href ?? "/"); return; } // nie auf dieselbe Seite
    if (verlauf().vorher === ziel && window.history.length > 1) { router.back(); return; }
    schreiben(S.ziel, ziel);
    router.push(ziel, { scroll: false });
  };

  return (
    <div className="nicht-drucken mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
      <Link href={ziel} onClick={klick} className="-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-[15px] font-semibold text-oz-700 hover:bg-oz-50">
        <Zeichen name="zurueck" className="h-4 w-4" />Zurück zu {text}
      </Link>
      {(krumen.length > 1 || aktuell) && (
        <nav aria-label="Brotkrumen" className="hidden min-w-0 sm:block">
          <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-slate-500">
            {krumen.map((k, i) => (
              <li key={k.href + i} className="flex min-w-0 items-center gap-1">
                {i > 0 && <Zeichen name="weiter" className="h-3.5 w-3.5 shrink-0" />}
                <Link href={adresse(k.href)} className="max-w-[16rem] truncate hover:text-slate-800 hover:underline">{k.text}</Link>
              </li>
            ))}
            {aktuell && (
              <li className="flex min-w-0 items-center gap-1">
                <Zeichen name="weiter" className="h-3.5 w-3.5 shrink-0" />
                <span aria-current="page" className="max-w-[18rem] truncate font-medium text-slate-700">{aktuell}</span>
              </li>
            )}
          </ol>
        </nav>
      )}
    </div>
  );
}

// ───────── Warnung bei ungespeicherten Änderungen ─────────

const schmutzig = new Set<HTMLFormElement>();
const ignoriert = (f: HTMLFormElement) => f.method.toLowerCase() === "get" || f.hasAttribute("data-kein-warnen") || f.getAttribute("role") === "search";
const hatAenderungen = () => [...schmutzig].some((f) => f.isConnected);

/** In das App-Layout eingebunden. Beobachtet alle Formulare; keine Änderung an einzelnen Seiten nötig. */
export function AenderungsWaechter() {
  const router = useRouter();
  const pfad = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ziel, setZiel] = useState<string | null>(null);

  useEffect(() => { schmutzig.clear(); }, [pfad]);

  useEffect(() => {
    const geaendert = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      const f = (t && "form" in t ? t.form : null) ?? t?.closest?.("form") ?? null;
      if (f && !ignoriert(f) && !t?.hasAttribute?.("data-kein-warnen")) schmutzig.add(f);
    };
    const zurueckgesetzt = (e: Event) => { schmutzig.delete(e.target as HTMLFormElement); };
    // Absenden löscht die Markierung NICHT: schlägt das Speichern fehl (Pflichtfeld, Dublette), bleiben die Eingaben
    // ungespeichert. Gelöscht wird erst beim Zurücksetzen des Formulars (Erfolg) oder beim Seitenwechsel (Weiterleitung).
    let gesendetAm = 0;
    const abgeschickt = () => { gesendetAm = Date.now(); };
    const schliessen = (e: BeforeUnloadEvent) => {
      if (hatAenderungen() && Date.now() - gesendetAm > 10_000) { e.preventDefault(); e.returnValue = ""; }
    };
    const klick = (e: MouseEvent) => {
      if (!hatAenderungen() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // Sprungmarke auf derselben Seite
      e.preventDefault();
      e.stopPropagation();
      setZiel(sicheresZiel(url.pathname + url.search + url.hash, "/"));
      dialog.current?.showModal();
    };
    document.addEventListener("input", geaendert, true);
    document.addEventListener("change", geaendert, true);
    document.addEventListener("reset", zurueckgesetzt, true);
    document.addEventListener("submit", abgeschickt, true);
    document.addEventListener("click", klick, true);
    window.addEventListener("beforeunload", schliessen);
    return () => {
      document.removeEventListener("input", geaendert, true);
      document.removeEventListener("change", geaendert, true);
      document.removeEventListener("reset", zurueckgesetzt, true);
      document.removeEventListener("submit", abgeschickt, true);
      document.removeEventListener("click", klick, true);
      window.removeEventListener("beforeunload", schliessen);
    };
  }, []);

  const verlassen = () => {
    dialog.current?.close();
    schmutzig.clear();
    if (ziel) router.push(ziel);
  };

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="warn-titel" aria-describedby="warn-text">
      <div className="p-6">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-800"><Zeichen name="warnung" /></div>
        <h2 id="warn-titel" className="text-lg font-semibold">Änderungen noch nicht gespeichert</h2>
        <p id="warn-text" className="mt-1 text-slate-600">Wenn Sie die Seite jetzt verlassen, gehen Ihre Eingaben verloren.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-zweit" onClick={verlassen}>Verlassen ohne Speichern</button>
          <button type="button" className="btn-primaer" autoFocus onClick={() => dialog.current?.close()}>Weiter bearbeiten</button>
        </div>
      </div>
    </dialog>
  );
}
