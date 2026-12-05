import "server-only";
// Liest gespeicherte E-Mails: .eml (Standard, z. B. aus Outlook für Mac, Thunderbird, Apple Mail) und .msg (Outlook für Windows).
import { simpleParser } from "mailparser";
import MsgReader from "@kenjiuno/msgreader";

export type GeleseneMail = { betreff: string | null; von: string | null; an: string | null; datum: Date | null; text: string; anhaenge: { name: string; typ: string; inhalt: Buffer }[] };

const typVon = (name: string) => ({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

export async function mailLesen(inhalt: Buffer, dateiname: string): Promise<GeleseneMail> {
  if (dateiname.toLowerCase().endsWith(".msg")) {
    const r = new MsgReader(inhalt.buffer.slice(inhalt.byteOffset, inhalt.byteOffset + inhalt.byteLength) as ArrayBuffer);
    const d = r.getFileData();
    if (d.error) throw new Error("Die .msg-Datei konnte nicht gelesen werden.");
    const anhaenge = (d.attachments ?? []).flatMap((a) => {
      try {
        const x = r.getAttachment(a);
        return x.fileName && x.content?.length ? [{ name: x.fileName, typ: typVon(x.fileName), inhalt: Buffer.from(x.content) }] : [];
      } catch { return []; }
    });
    return {
      betreff: d.subject ?? null,
      von: d.senderName && d.senderEmail ? `${d.senderName} <${d.senderEmail}>` : d.senderEmail ?? d.senderName ?? null,
      an: (d.recipients ?? []).map((x) => x.email ?? x.name).filter(Boolean).join(", ") || null,
      datum: d.messageDeliveryTime ? new Date(d.messageDeliveryTime) : d.clientSubmitTime ? new Date(d.clientSubmitTime) : null,
      text: (d.body ?? "").trim(),
      anhaenge,
    };
  }
  const m = await simpleParser(inhalt);
  const adresse = (v: typeof m.from | typeof m.to) => (Array.isArray(v) ? v.map((x) => x.text).join(", ") : v?.text) ?? null;
  return {
    betreff: m.subject ?? null,
    von: adresse(m.from),
    an: adresse(m.to),
    datum: m.date ?? null,
    text: (m.text ?? (typeof m.html === "string" ? m.html.replace(/<[^>]+>/g, " ") : "")).trim(),
    anhaenge: m.attachments.filter((a) => a.contentDisposition !== "inline" || a.contentType === "application/pdf").map((a) => ({ name: a.filename ?? "anhang", typ: a.contentType, inhalt: a.content })),
  };
}
