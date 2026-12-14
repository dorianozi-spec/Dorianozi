import "server-only";
// KI-Anbindung für den Threema-Assistenten – nur Anbieter in der EU oder eigener Server.
// Standard: IONOS AI Model Hub (Rechenzentrum in Deutschland, OpenAI-kompatible Schnittstelle).
// Später (Mini-PC): KI_API_URL auf den eigenen Server stellen, z. B. http://127.0.0.1:11434/v1 (Ollama).
// Sperre: Adressen außerhalb der Liste werden abgelehnt, damit nicht versehentlich ein US-Dienst eingetragen wird.
import { externAbruf } from "../abruf";
import { freigabePruefen } from "../datenschutz/dienste";
import { KI_STANDARD_URL, kiAdresseErlaubt } from "./regeln";

export { KI_STANDARD_URL, kiAdresseErlaubt };

export const kiUrl = () => (process.env.KI_API_URL || KI_STANDARD_URL).replace(/\/+$/, "");
export const kiEuAktiv = () => Boolean(process.env.KI_API_KEY && process.env.KI_MODELL && kiAdresseErlaubt(kiUrl()));

export type Nachricht =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: Werkzeugaufruf[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type Werkzeugaufruf = { id: string; type: "function"; function: { name: string; arguments: string } };
export type WerkzeugBeschreibung = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

export async function kiAntwort(messages: Nachricht[], tools: WerkzeugBeschreibung[]): Promise<{ content: string | null; tool_calls?: Werkzeugaufruf[] }> {
  if (!kiEuAktiv()) throw new Error("KI ist nicht eingerichtet (KI_API_KEY, KI_MODELL) oder die Adresse ist nicht erlaubt.");
  await freigabePruefen("ki-eu");
  const r = await externAbruf(`${kiUrl()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.KI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.KI_MODELL, messages, tools, tool_choice: "auto", temperature: 0.2, max_tokens: 1500 }),
  }, 90_000);
  if (!r.ok) throw new Error(`KI-Dienst antwortet mit Fehler ${r.status}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string | null; tool_calls?: Werkzeugaufruf[] } }[] };
  const m = j.choices?.[0]?.message;
  if (!m) throw new Error("KI-Antwort leer");
  return { content: m.content ?? null, tool_calls: m.tool_calls?.length ? m.tool_calls : undefined };
}
