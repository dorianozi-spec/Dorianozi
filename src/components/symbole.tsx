// Einheitliche Strich-Symbole (24 × 24, 1,75 px Linie, Farbe = Textfarbe).
// Ersetzt die Emojis in Navigation und Kopfzeilen. Dekorativ: aria-hidden, die Bedeutung trägt der Text daneben.
import type { SVGProps } from "react";

const PFADE = {
  uebersicht: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  anfragen: <><path d="M3.5 13.5h4.2l1.6 2.5h5.4l1.6-2.5h4.2" /><path d="M5.6 5.5h12.8l2.1 8v5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-5z" /></>,
  kunden: <><circle cx="9" cy="8" r="3.5" /><path d="M2.8 20c.6-3.4 3.1-5.5 6.2-5.5s5.6 2.1 6.2 5.5" /><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4" /><path d="M18 14.8c1.8.8 3 2.6 3.3 5.2" /></>,
  auftraege: <><rect x="4.5" y="4.5" width="15" height="16" rx="2" /><path d="M9 4.5V3.8A.8.8 0 0 1 9.8 3h4.4a.8.8 0 0 1 .8.8v.7" /><path d="M8.5 11h7M8.5 15h5" /></>,
  planung: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 17h2M11 17h2" /></>,
  anlagen: <><path d="M12 2.8v18.4M4 7.4l16 9.2M4 16.6l16-9.2" /><path d="m9.6 4.2 2.4 2 2.4-2M9.6 19.8l2.4-2 2.4 2M4.6 10.4l2.9-.9-.7-3M17.2 17.5l-.7-3 2.9-.9M4.6 13.6l2.9.9-.7 3M17.2 6.5l-.7 3 2.9.9" /></>,
  dokumente: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M8.5 13h7M8.5 16.5h7" /></>,
  einstellungen: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  sicherheit: <><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" /></>,
  mehr: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  zurueck: <><path d="M19 12H5M11 6l-6 6 6 6" /></>,
  weiter: <><path d="m9 6 6 6-6 6" /></>,
  suche: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.4-4.4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  abmelden: <><path d="M14.5 4.5h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3" /><path d="M10 16.5 5.5 12 10 7.5M5.5 12h10" /></>,
  telefon: <><path d="M5.2 3.5h3l1.6 4.2-2 1.3a10.5 10.5 0 0 0 5.2 5.2l1.3-2 4.2 1.6v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3.2 5.7a2 2 0 0 1 2-2.2z" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  web: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5M12 3.5C9.7 5.9 8.6 8.7 8.6 12s1.1 6.1 3.4 8.5" /></>,
  chat: <><path d="M20.5 11.5a8 8 0 0 1-11.8 7.1L3.5 20l1.4-4.8a8 8 0 1 1 15.6-3.7z" /></>,
  warnung: <><path d="M10.3 4.2 2.9 17.5a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>,
  funke: <><path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z" /></>,
  haken: <><path d="m5 12.5 4.5 4.5L19 7.5" /></>,
  kreuz: <><path d="M6 6l12 12M18 6 6 18" /></>,
  aufgabe: <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="m8 12 2.8 2.8L16.5 9" /></>,
  uhr: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  ort: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  sonne: <><circle cx="12" cy="12" r="3.8" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" /></>,
  mond: <><path d="M19.5 14.8A7.8 7.8 0 1 1 9.2 4.5a6.3 6.3 0 0 0 10.3 10.3z" /></>,
  bildschirm: <><rect x="3" y="4.5" width="18" height="12" rx="2" /><path d="M9 20h6M12 16.5V20" /></>,
  sortierung: <><path d="m8 9 4-4 4 4M8 15l4 4 4-4" /></>,
  auf: <><path d="m7 14 5-5 5 5" /></>,
  ab: <><path d="m7 10 5 5 5-5" /></>,
  stift: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /></>,
  start: <><path d="M7.5 5v14l11-7z" /></>,
  pause: <><path d="M8.5 5.5v13M15.5 5.5v13" /></>,
  stopp: <><rect x="6" y="6" width="12" height="12" rx="1.5" /></>,
  auto: <><path d="M4 16.5V12l2-5.5h12l2 5.5v4.5" /><path d="M3.5 16.5h17M4 12h16" /><circle cx="7.5" cy="17" r="1.8" /><circle cx="16.5" cy="17" r="1.8" /></>,
  navi: <><path d="m3.5 10.8 17-7.3-7.3 17-2.1-7.6z" /></>,
} as const;

export type ZeichenName = keyof typeof PFADE;

export function Zeichen({ name, className = "h-5 w-5", ...rest }: { name: ZeichenName; className?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className} {...rest}>
      {PFADE[name]}
    </svg>
  );
}
