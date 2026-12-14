import "server-only";
import { freigabePruefen } from "./datenschutz/dienste";
import { externAbruf } from "./abruf";
// WhatsApp Business (Meta Cloud API).
//  • Nachrichten vom Team (Nummern in WHATSAPP_ERLAUBTE_NUMMERN) → als Notiz in den Posteingang des Büros.
//  • Nachrichten von allen anderen (Kunden) → landen im Posteingang, optional mit kurzer automatischer Antwort.
import { createHmac, timingSafeEqual } from "node:crypto";
import { fehlerText } from "./log";
import { nachrichtAblegen } from "./eingang";

const API = process.env.WHATSAPP_API_VERSION || "v23.0";
export const whatsappAktiv = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET);

export const nummerNormal = (s: string) => s.replace(/[^\d]/g, "").replace(/^00/, "").replace(/^0(?=1)/, "49");
export const teamNummern = () => (process.env.WHATSAPP_ERLAUBTE_NUMMERN ?? "").split(/[,; ]+/).filter(Boolean).map(nummerNormal);

/** Prüft die Signatur von Meta (X-Hub-Signature-256), damit niemand Nachrichten fälschen kann. */
export function signaturOk(rohtext: string, kopf: string | null): boolean {
  if (!kopf?.startsWith("sha256=") || !process.env.WHATSAPP_APP_SECRET) return false;
  const soll = Buffer.from(createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(rohtext).digest("hex"));
  const ist = Buffer.from(kopf.slice(7));
  return soll.length === ist.length && timingSafeEqual(soll, ist);
}

export async function whatsappSenden(an: string, text: string) {
  await freigabePruefen("whatsapp"); // Datenschutz: nur mit Freigabe
  const r = await externAbruf(`https://graph.facebook.com/${API}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: an, type: "text", text: { body: text.slice(0, 4000) } }),
  });
  if (!r.ok) console.error("WhatsApp senden fehlgeschlagen:", r.status, fehlerText((await r.text()).slice(0, 300).replace(/\+?\d[\d\s/-]{6,}\d/g, "[Nummer]")));
}

type Eingehend = { from: string; id: string; timestamp: string; type: string; text?: { body: string }; image?: { caption?: string }; document?: { caption?: string; filename?: string } };
type Webhook = { entry?: { changes?: { value?: { messages?: Eingehend[]; contacts?: { wa_id: string; profile?: { name?: string } }[] } }[] }[] };

/** Verarbeitet einen Webhook-Aufruf von Meta. */
export async function webhookVerarbeiten(daten: Webhook) {
  for (const entry of daten.entry ?? []) for (const ch of entry.changes ?? []) {
    const v = ch.value;
    for (const m of v?.messages ?? []) {
      const name = v?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
      const text = m.text?.body ?? m.image?.caption ?? m.document?.caption ?? `[${m.type}${m.document?.filename ? `: ${m.document.filename}` : ""}]`;
      if (teamNummern().includes(nummerNormal(m.from))) {
        // Nachrichten vom Team landen als Notiz im Posteingang des Büros (kein KI-Assistent mehr)
        const p = await nachrichtAblegen({ quelle: "WHATSAPP", externeId: `wa:${m.id}`, von: `Team (WhatsApp +${m.from})`, kontakt: m.from, betreff: "Notiz vom Team", text, empfangenAm: new Date(Number(m.timestamp) * 1000) });
        if (p) await whatsappSenden(m.from, "Notiz ist im Posteingang des Büros.");
      } else {
        const p = await nachrichtAblegen({ quelle: "WHATSAPP", externeId: `wa:${m.id}`, von: `${name ?? "WhatsApp"} (+${m.from})`, kontakt: m.from, text, empfangenAm: new Date(Number(m.timestamp) * 1000) });
        if (p && process.env.WHATSAPP_AUTOANTWORT) await whatsappSenden(m.from, process.env.WHATSAPP_AUTOANTWORT);
      }
    }
  }
}
