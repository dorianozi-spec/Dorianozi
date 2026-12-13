"use client";
// Knöpfe für Passkeys: "Mit Passkey anmelden" (Login-Seite) und "Passkey hinzufügen" (Mein Zugang).
// Die eigentliche Prüfung macht der Server (src/lib/passkey.ts); hier wird nur das Gerät gefragt.
import { useEffect, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";

async function senden(pfad: string, daten: object): Promise<Record<string, unknown>> {
  const res = await fetch(pfad, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(daten), credentials: "same-origin" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof j.fehler === "string" ? j.fehler : "Das hat nicht geklappt. Bitte noch einmal versuchen.");
  return j;
}

function geraeteFehler(e: unknown): string {
  // Abbrechen im Geräte-Dialog ist kein Fehler, den man erklären muss
  if (e instanceof WebAuthnError && e.code === "ERROR_CEREMONY_ABORTED") return "Abgebrochen.";
  if (e instanceof Error && e.name === "NotAllowedError") return "Abgebrochen oder Zeit abgelaufen.";
  if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "Dieses Gerät ist schon eingerichtet.";
  return e instanceof Error ? e.message : "Das hat nicht geklappt.";
}

export function PasskeyAnmelden() {
  const [moeglich, setMoeglich] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  useEffect(() => setMoeglich(browserSupportsWebAuthn()), []);
  if (!moeglich) return null;
  return (
    <div className="mt-6 border-t border-slate-200 pt-6">
      {fehler && <div role="alert" className="hinweis-gefahr mb-3">{fehler}</div>}
      <button
        type="button"
        className="btn-zweit w-full"
        disabled={laeuft}
        onClick={async () => {
          setFehler(null);
          setLaeuft(true);
          try {
            const optionen = await senden("/api/passkey/anmelden", { schritt: "optionen" });
            const antwort = await startAuthentication({ optionsJSON: optionen as never });
            const ergebnis = await senden("/api/passkey/anmelden", { schritt: "pruefen", antwort });
            window.location.assign(typeof ergebnis.weiter === "string" && ergebnis.weiter.startsWith("/") ? ergebnis.weiter : "/");
          } catch (e) {
            setFehler(geraeteFehler(e));
            setLaeuft(false);
          }
        }}
      >
        {laeuft ? "Bitte am Gerät bestätigen …" : "Mit Passkey anmelden"}
      </button>
      <p className="mt-2 text-center text-xs text-slate-500">Fingerabdruck, Gesicht oder Geräte-PIN statt Passwort und Code</p>
    </div>
  );
}

export function PasskeyHinzufuegen() {
  const [moeglich, setMoeglich] = useState<boolean | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok?: string; fehler?: string } | null>(null);
  useEffect(() => setMoeglich(browserSupportsWebAuthn()), []);
  if (moeglich === false) return <p className="text-sm text-slate-600">Dieser Browser unterstützt keine Passkeys.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        setMeldung(null);
        setLaeuft(true);
        try {
          const optionen = await senden("/api/passkey/registrieren", { schritt: "optionen", passwort: String(fd.get("passwort") ?? "") });
          const antwort = await startRegistration({ optionsJSON: optionen as never });
          await senden("/api/passkey/registrieren", { schritt: "pruefen", antwort, name: String(fd.get("name") ?? "") });
          form.reset();
          setMeldung({ ok: "Passkey eingerichtet. Ab jetzt können Sie sich damit anmelden." });
          window.location.reload();
        } catch (err) {
          setMeldung({ fehler: geraeteFehler(err) });
        } finally {
          setLaeuft(false);
        }
      }}
    >
      {meldung?.fehler && <div role="alert" className="hinweis-gefahr">{meldung.fehler}</div>}
      {meldung?.ok && <div role="status" className="hinweis-ok">{meldung.ok}</div>}
      <label className="block">
        <span className="label">Name des Geräts</span>
        <input name="name" maxLength={60} placeholder="z. B. iPhone Dorian" className="feld" autoComplete="off" />
      </label>
      <label className="block">
        <span className="label">Ihr Passwort zur Bestätigung<span className="text-red-600"> *</span></span>
        <input name="passwort" type="password" required className="feld" autoComplete="current-password" />
      </label>
      <button type="submit" className="btn-primaer" disabled={laeuft || !moeglich}>{laeuft ? "Bitte am Gerät bestätigen …" : "Passkey hinzufügen"}</button>
    </form>
  );
}
