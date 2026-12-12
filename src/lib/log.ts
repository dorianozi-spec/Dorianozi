// Protokolle (docker logs) ohne personenbezogene Daten: nur Art und Meldung eines Fehlers,
// nie das ganze Fehlerobjekt (Prisma hängt sonst z. B. die gesendeten Daten an).
export function fehlerText(e: unknown): string {
  if (e instanceof Error) {
    const code = (e as { code?: unknown }).code;
    const status = (e as { status?: unknown }).status;
    const meldung = e.message.split("\n")[0].replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[E-Mail]").replace(/\+?\d[\d\s/-]{6,}\d/g, "[Nummer]").slice(0, 300);
    return [e.name, typeof code === "string" ? code : null, typeof status === "number" ? `HTTP ${status}` : null, meldung].filter(Boolean).join(" · ");
  }
  return typeof e === "string" ? e.slice(0, 300) : "Unbekannter Fehler";
}
