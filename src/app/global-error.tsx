"use client";
// Letzte Fehlerseite (ASVS 16.5.4): greift, wenn sogar das Grundgerüst der Seite (layout.tsx) scheitert.
// Ersetzt die ganze Seite, daher eigenes <html>/<body> und nur einfache, eingebaute Gestaltung.
// Keine technischen Details (Stapel, SQL, Pfade), nur eine Kennung zum Nachschlagen im Server-Log.
export default function GlobalerFehler({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="de">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "3rem 1rem", background: "#f8fafc", color: "#0f172a" }}>
        <main style={{ maxWidth: "32rem", margin: "0 auto" }}>
          <div role="alert" style={{ border: "1px solid #fecaca", background: "#fef2f2", borderRadius: "0.75rem", padding: "1rem" }}>
            <h1 style={{ fontSize: "1.1rem", margin: 0 }}>Das CRM konnte diese Seite nicht laden.</h1>
            <p style={{ fontSize: "0.9rem" }}>Bitte versuchen Sie es noch einmal. Wenn es wieder passiert, nennen Sie dem Chef diese Kennung.</p>
            {error.digest && <p style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>Kennung: {error.digest}</p>}
          </div>
          <p style={{ marginTop: "1rem", display: "flex", gap: "0.75rem" }}>
            <button type="button" onClick={reset} style={{ padding: "0.5rem 1rem", borderRadius: "0.5rem", border: 0, background: "#0b2a45", color: "#fff", cursor: "pointer" }}>Noch einmal versuchen</button>
            <a href="/" style={{ padding: "0.5rem 1rem", color: "#0b2a45" }}>Zur Startseite</a>
          </p>
        </main>
      </body>
    </html>
  );
}
