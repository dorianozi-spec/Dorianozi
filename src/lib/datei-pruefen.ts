// Hochgeladene Dateien am Inhalt erkennen ("Magic Bytes"), nicht an Endung oder Browser-Angabe.
// So kann niemand z. B. eine HTML-Seite als "rechnung.png" hochladen. Ohne Datenbank, testbar.
import { dateiTyp } from "./bewerbung-pruefen";
import { bildart } from "./bild-bereinigen";

export { dateiTyp };

const beginntMit = (b: Uint8Array, sig: number[], ab = 0) => sig.every((x, i) => b[ab + i] === x);
const ZIP = [0x50, 0x4b, 0x03, 0x04]; // docx, xlsx, zip
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // doc, xls, msg (altes Office-Format)

function istText(b: Uint8Array) {
  const n = Math.min(b.length, 8192);
  for (let i = 0; i < n; i++) if (b[i] === 0) return false;
  return true;
}

/** Passt der Inhalt zur Endung? Gibt den echten MIME-Typ zurück (oder null = ablehnen). */
export function inhaltPasst(b: Uint8Array, endung: string): string | null {
  const e = endung.toLowerCase();
  const bild = dateiTyp(b);
  switch (e) {
    case "pdf": return bild?.typ === "application/pdf" ? bild.typ : null;
    case "jpg": case "jpeg": return bild?.typ === "image/jpeg" ? bild.typ : null;
    case "png": return bild?.typ === "image/png" ? bild.typ : null;
    case "webp": return bild?.typ === "image/webp" ? bild.typ : null;
    case "heic": return bildart(b) === "heic" ? "image/heic" : null; // "ftyp" + HEIF-Kennung (kein umbenanntes Video)
    case "docx": return beginntMit(b, ZIP) ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : null;
    case "xlsx": return beginntMit(b, ZIP) ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : null;
    case "zip": return beginntMit(b, ZIP) ? "application/zip" : null;
    case "doc": return beginntMit(b, OLE) ? "application/msword" : null;
    case "xls": return beginntMit(b, OLE) ? "application/vnd.ms-excel" : null;
    case "msg": return beginntMit(b, OLE) ? "application/vnd.ms-outlook" : null;
    case "dwg": return beginntMit(b, [0x41, 0x43, 0x31, 0x30]) ? "image/vnd.dwg" : null; // "AC10"
    case "eml": return istText(b) ? "message/rfc822" : null;
    case "txt": return istText(b) ? "text/plain" : null;
    case "csv": return istText(b) ? "text/csv" : null;
    default: return null;
  }
}
