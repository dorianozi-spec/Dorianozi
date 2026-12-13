// Erneute Bestätigung vor Exporten und Sicherheits-Einstellungen (gilt danach 10 Minuten).
import Link from "next/link";
import { requireSitzung } from "@/lib/auth";
import { sicheresZiel } from "@/lib/bereiche";
import { BESTAETIGUNG_MINUTEN } from "@/lib/sitzung-regeln";
import { Formular, Absenden } from "@/components/formular";
import { erneutBestaetigen } from "../actions";
import { LoginHuelle } from "../huelle";

export const dynamic = "force-dynamic";

export default async function BestaetigenSeite({ searchParams }: { searchParams: Promise<{ weiter?: string }> }) {
  await requireSitzung();
  const weiter = sicheresZiel((await searchParams).weiter);
  return (
    <LoginHuelle titel="Kurz bestätigen">
      <p className="mb-4 text-slate-600">
        Für Exporte und Sicherheits-Einstellungen fragt das CRM noch einmal nach Ihrem Code. Danach gilt die Bestätigung {BESTAETIGUNG_MINUTEN} Minuten,
        Sie kommen zurück zur vorherigen Seite und klicken die Aktion noch einmal an.
      </p>
      <Formular action={erneutBestaetigen.bind(null, weiter)}>
        <label className="block">
          <span className="label">Code aus der Authenticator-App</span>
          <input name="code" autoComplete="one-time-code" required autoFocus maxLength={20}
            className="feld text-center text-2xl tracking-[0.3em]" placeholder="000000" aria-describedby="notfall-hinweis" />
        </label>
        <p id="notfall-hinweis" className="text-sm text-slate-500">Handy nicht zur Hand? Hier geht auch einer Ihrer Notfall-Codes (z. B. ABCDE-FGHJK).</p>
        <Absenden className="btn-primaer w-full">Bestätigen</Absenden>
      </Formular>
      <Link href={weiter} className="mt-4 inline-block text-sm text-oz-700 hover:underline">← Abbrechen und zurück</Link>
    </LoginHuelle>
  );
}
