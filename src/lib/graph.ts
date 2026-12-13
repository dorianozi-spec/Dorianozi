import "server-only";
import { freigabePruefen } from "./datenschutz/dienste";
import { externAbruf } from "./abruf";
// Microsoft 365 / Outlook über die Microsoft Graph API (App-Registrierung in Microsoft Entra, "Anwendungsberechtigung").
// Benötigt: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_POSTFACH (z. B. info@oz-kaelte.de)
// Berechtigungen der App: Mail.ReadWrite (Lesen + als gelesen markieren), optional Mail.Send.
// Tipp: Zugriff per "Application Access Policy" auf genau dieses Postfach beschränken (siehe docs/INTEGRATIONEN.md).

export const outlookAktiv = () => Boolean(process.env.MS_TENANT_ID && process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET && process.env.MS_POSTFACH);

let token: { wert: string; bis: number } | null = null;

async function zugriffstoken(): Promise<string> {
  await freigabePruefen("microsoft365"); // Datenschutz: nur mit Freigabe
  if (token && token.bis > Date.now() + 60_000) return token.wert;
  const r = await externAbruf(`https://login.microsoftonline.com/${encodeURIComponent(process.env.MS_TENANT_ID!)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID!, client_secret: process.env.MS_CLIENT_SECRET!, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  if (!r.ok) throw new Error(`Microsoft-Anmeldung fehlgeschlagen (${r.status}). Bitte Zugangsdaten unter Integrationen prüfen.`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  token = { wert: j.access_token, bis: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

async function graph<T>(pfad: string, init: RequestInit = {}): Promise<T> {
  const r = await externAbruf(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(process.env.MS_POSTFACH!)}${pfad}`, {
    ...init,
    headers: { Authorization: `Bearer ${await zugriffstoken()}`, "Content-Type": "application/json", Prefer: 'outlook.body-content-type="text"', ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`Outlook-Fehler ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (r.status === 202 || r.status === 204 ? null : await r.json()) as T;
}

export type Mail = {
  id: string;
  subject: string | null;
  receivedDateTime: string;
  hasAttachments: boolean;
  from?: { emailAddress: { name?: string; address: string } };
  body: { content: string };
};

export async function ungeleseneMails(max = 25): Promise<Mail[]> {
  const q = new URLSearchParams({ $filter: "isRead eq false", $top: String(max), $orderby: "receivedDateTime asc", $select: "id,subject,receivedDateTime,hasAttachments,from,body" });
  const r = await graph<{ value: Mail[] }>(`/mailFolders/inbox/messages?${q}`);
  return r.value;
}

export type Anhang = { name: string; contentType: string; size: number; contentBytes?: string; "@odata.type": string };

export async function anhaenge(mailId: string): Promise<Anhang[]> {
  const r = await graph<{ value: Anhang[] }>(`/messages/${encodeURIComponent(mailId)}/attachments`);
  return r.value.filter((a) => a["@odata.type"] === "#microsoft.graph.fileAttachment");
}

export async function alsGelesen(mailId: string) {
  await graph(`/messages/${encodeURIComponent(mailId)}`, { method: "PATCH", body: JSON.stringify({ isRead: true }) });
}

/** E-Mail aus dem Firmenpostfach senden (braucht Mail.Send). */
export async function mailSenden(an: string, betreff: string, text: string) {
  await graph(`/sendMail`, {
    method: "POST",
    body: JSON.stringify({ message: { subject: betreff, body: { contentType: "Text", content: text }, toRecipients: [{ emailAddress: { address: an } }] }, saveToSentItems: true }),
  });
}
