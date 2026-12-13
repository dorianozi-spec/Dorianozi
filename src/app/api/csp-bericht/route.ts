// Meldeadresse für CSP-Verstöße (report-uri / report-to aus src/proxy.ts und next.config.ts).
// Öffentlich (Browser schicken Berichte ohne Anmeldung), daher: nur JSON, höchstens 16 KB,
// Bremse je Absender und insgesamt, Inhalt bereinigt; Antwort immer 204 ohne Inhalt.
import { headers } from "next/headers";
import { cspBerichtLesen, MAX_BERICHT_BYTES } from "@/lib/csp-bericht";
import { fehlversuchBremse, ipAusKopf } from "@/lib/bremse";

const jeAbsender = fehlversuchBremse(60, 15 * 60_000);
const insgesamt = fehlversuchBremse(1000, 60 * 60_000);
const leer = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  const ip = ipAusKopf((await headers()).get("x-forwarded-for"));
  if (jeAbsender.gesperrt(ip) || insgesamt.gesperrt("alle")) return leer();
  jeAbsender.fehlversuch(ip);
  insgesamt.fehlversuch("alle");
  const typ = req.headers.get("content-type") ?? "";
  if (!/^application\/(csp-report|reports\+json|json)\b/i.test(typ)) return leer();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BERICHT_BYTES) return leer();
  const text = await req.text();
  if (text.length > MAX_BERICHT_BYTES) return leer();
  let roh: unknown;
  try { roh = JSON.parse(text); } catch { return leer(); }
  for (const v of cspBerichtLesen(roh)) console.warn(JSON.stringify({ ereignis: "csp-verstoss", zeit: new Date().toISOString(), ...v }));
  return leer();
}
