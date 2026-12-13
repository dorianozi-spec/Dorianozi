// Fotos prüfen und bereinigen, bevor sie gespeichert werden (ASVS 5.2.6 und 14.2.8).
//
// 1. Pixelgrenze: Ein Bild mit z. B. 60.000 × 60.000 Pixeln ist als Datei klein, braucht beim Anzeigen aber
//    Gigabytes Speicher ("Pixel-Flut"). Solche Bilder werden abgelehnt.
// 2. Metadaten: Handyfotos enthalten oft GPS-Ort, Gerät, Seriennummer und Aufnahmezeit (EXIF/XMP).
//    Diese werden entfernt. Nur die Drehung (Orientierung) bleibt, damit das Foto richtig herum angezeigt wird.
//
// Das Bild selbst wird dabei nicht neu berechnet: Es werden nur Metadaten-Blöcke weggelassen (JPEG, PNG, WebP)
// bzw. bei HEIC an Ort und Stelle mit Nullen überschrieben. Ist der Aufbau einer Datei unerwartet, bleibt sie
// unverändert und der Aufrufer erfährt das über `vollstaendig: false`.
//
// Nicht für Eingangsrechnungen/Belege verwenden: Die müssen unverändert aufbewahrt werden (GoBD).
// Dort nur `bildZuGross` prüfen. Ohne Datenbank, ohne "server-only", testbar.

/** Höchstens 120 Megapixel (deckt auch 108-MP-Handykameras und Panoramen ab). */
export const MAX_PIXEL = 120_000_000;

export type BildMasse = { breite: number; hoehe: number };

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
const u32le = (b: Uint8Array, i: number) => ((b[i + 3] << 24) >>> 0) + ((b[i + 2] << 16) | (b[i + 1] << 8) | b[i]);
const text = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
const beginnt = (b: Uint8Array, i: number, s: string) => i + s.length <= b.length && text(b, i, s.length) === s;

export type Bildart = "jpeg" | "png" | "webp" | "heic";

export function bildart(b: Uint8Array): Bildart | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (beginnt(b, 0, "\x89PNG\r\n\x1a\n")) return "png";
  if (beginnt(b, 0, "RIFF") && beginnt(b, 8, "WEBP")) return "webp";
  if (beginnt(b, 4, "ftyp") && ["heic", "heix", "heim", "heis", "mif1", "msf1", "hevc"].includes(text(b, 8, 4))) return "heic";
  return null;
}

// ---------- Bildgröße ----------

function jpegMasse(b: Uint8Array): BildMasse | null {
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null; // Bilddaten beginnen, ohne dass die Größe genannt wurde
    const len = u16be(b, i + 2);
    if (len < 2) return null;
    const sof = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
    if (sof) {
      if (i + 9 > b.length) return null;
      const hoehe = u16be(b, i + 5), breite = u16be(b, i + 7);
      return hoehe && breite ? { breite, hoehe } : null;
    }
    i += 2 + len;
  }
  return null;
}

function webpMasse(b: Uint8Array): BildMasse | null {
  const art = text(b, 12, 4), d = 20;
  if (art === "VP8X" && b.length >= d + 10) return { breite: (b[d + 4] | (b[d + 5] << 8) | (b[d + 6] << 16)) + 1, hoehe: (b[d + 7] | (b[d + 8] << 8) | (b[d + 9] << 16)) + 1 };
  if (art === "VP8L" && b.length >= d + 5 && b[d] === 0x2f) {
    const bits = u32le(b, d + 1);
    return { breite: (bits & 0x3fff) + 1, hoehe: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (art === "VP8 " && b.length >= d + 10 && b[d + 3] === 0x9d && b[d + 4] === 0x01 && b[d + 5] === 0x2a) {
    return { breite: u16le(b, d + 6) & 0x3fff, hoehe: u16le(b, d + 8) & 0x3fff };
  }
  return null;
}

type Box = { typ: string; start: number; inhalt: number; ende: number };

/** ISO-Boxen (HEIC) zwischen von und bis auflisten. */
function boxen(b: Uint8Array, von: number, bis: number): Box[] | null {
  const liste: Box[] = [];
  let i = von;
  while (i + 8 <= bis) {
    let groesse = u32be(b, i), kopf = 8;
    if (groesse === 1) {
      if (i + 16 > bis) return null;
      groesse = u32be(b, i + 8) * 2 ** 32 + u32be(b, i + 12);
      kopf = 16;
    } else if (groesse === 0) groesse = bis - i;
    if (groesse < kopf || i + groesse > bis) return null;
    liste.push({ typ: text(b, i + 4, 4), start: i, inhalt: i + kopf, ende: i + groesse });
    i += groesse;
  }
  return liste;
}

const kind = (b: Uint8Array, box: Box, typ: string, voll = false) => boxen(b, box.inhalt + (voll ? 4 : 0), box.ende)?.find((x) => x.typ === typ);

function heicMeta(b: Uint8Array) {
  const meta = boxen(b, 0, b.length)?.find((x) => x.typ === "meta");
  return meta ? { meta, liste: boxen(b, meta.inhalt + 4, meta.ende) ?? [] } : null;
}

function heicMasse(b: Uint8Array): BildMasse | null {
  const m = heicMeta(b);
  const iprp = m?.liste.find((x) => x.typ === "iprp");
  const ipco = iprp && kind(b, iprp, "ipco");
  if (!ipco) return null;
  // Größte angegebene Fläche nehmen (Gesamtbild eines Kachel-Gitters ist die größte)
  let best: BildMasse | null = null;
  for (const x of boxen(b, ipco.inhalt, ipco.ende) ?? []) {
    if (x.typ !== "ispe" || x.inhalt + 12 > x.ende) continue;
    const breite = u32be(b, x.inhalt + 4), hoehe = u32be(b, x.inhalt + 8);
    if (!best || breite * hoehe > best.breite * best.hoehe) best = { breite, hoehe };
  }
  return best;
}

/** Breite und Höhe in Pixeln aus dem Dateikopf; null, wenn kein bekanntes Bild oder Kopf unlesbar. */
export function bildMasse(b: Uint8Array): BildMasse | null {
  try {
    switch (bildart(b)) {
      case "jpeg": return jpegMasse(b);
      case "png": return b.length >= 24 && beginnt(b, 12, "IHDR") ? { breite: u32be(b, 16), hoehe: u32be(b, 20) } : null;
      case "webp": return webpMasse(b);
      case "heic": return heicMasse(b);
      default: return null;
    }
  } catch {
    return null;
  }
}

/** Fehlertext, wenn das Bild zu viele Pixel hat oder seine Größe nicht lesbar ist; sonst null. Keine Bilder → null. */
export function bildZuGross(b: Uint8Array, max = MAX_PIXEL): string | null {
  if (!bildart(b)) return null;
  const m = bildMasse(b);
  if (!m || !(m.breite > 0) || !(m.hoehe > 0)) return "Die Bildgröße ist nicht lesbar. Bitte das Foto neu speichern oder als JPG hochladen.";
  if (m.breite * m.hoehe > max) return `Das Bild ist zu groß (${Math.round((m.breite * m.hoehe) / 1e6)} Megapixel, höchstens ${Math.round(max / 1e6)}). Bitte mit geringerer Auflösung hochladen.`;
  return null;
}

// ---------- Metadaten entfernen ----------

export type Bereinigt = { inhalt: Buffer; entfernt: string[]; vollstaendig: boolean };

const unveraendert = (b: Buffer, vollstaendig: boolean): Bereinigt => ({ inhalt: b, entfernt: [], vollstaendig });

/** Drehung (EXIF-Tag 0x0112) aus einem TIFF-Block lesen, der bei Position t beginnt. */
function exifDrehung(seg: Uint8Array, t: number): number | null {
  if (seg.length < t + 8) return null;
  const le = beginnt(seg, t, "II*\0");
  if (!le && !beginnt(seg, t, "MM\0*")) return null;
  const r16 = (i: number) => (le ? u16le(seg, t + i) : u16be(seg, t + i));
  const r32 = (i: number) => (le ? u32le(seg, t + i) : u32be(seg, t + i));
  const ifd = r32(4);
  if (t + ifd + 2 > seg.length) return null;
  const n = r16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + 12 * k;
    if (t + e + 12 > seg.length) return null;
    if (r16(e) === 0x0112 && r16(e + 2) === 3) {
      const v = r16(e + 8);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

/** Kleinster gültiger TIFF-Block (26 Byte), der nur die Drehung enthält. */
function drehungTiff(v: number): Buffer {
  const b = Buffer.alloc(26);
  b.write("MM\0*", 0, "latin1");
  b.writeUInt32BE(8, 4); // erstes IFD direkt nach dem Kopf
  b.writeUInt16BE(1, 8); // ein Eintrag
  b.writeUInt16BE(0x0112, 10);
  b.writeUInt16BE(3, 12); // SHORT
  b.writeUInt32BE(1, 14);
  b.writeUInt16BE(v, 18);
  b.writeUInt32BE(0, 22); // kein weiteres IFD
  return b;
}

/** Enthält der TIFF-Block nur die Drehung (so, wie wir ihn selbst schreiben)? Dann kann er bleiben. */
const nurDrehung = (tiff: Uint8Array) => {
  const v = exifDrehung(tiff, 0);
  return !!v && Buffer.from(tiff).equals(drehungTiff(v));
};

const CRC_TABELLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABELLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function jpegBereinigen(b: Buffer): Bereinigt {
  const teile: Buffer[] = [b.subarray(0, 2)];
  const entfernt = new Set<string>();
  let drehung: number | null = null;
  let app0 = false, ende = false, i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff || i + 1 >= b.length) return unveraendert(b, false);
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) { teile.push(b.subarray(i, i + 2)); i += 2; ende = true; break; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { teile.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) return unveraendert(b, false);
    const len = u16be(b, i + 2);
    if (len < 2 || i + 2 + len > b.length) return unveraendert(b, false);
    const seg = b.subarray(i, i + 2 + len);
    i += 2 + len;
    if (m === 0xda) {
      // Bilddaten bis zum nächsten echten Marker übernehmen (FF00 = maskiertes FF, FFD0–D7 = Neustart-Marker)
      const start = i;
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      if (i + 1 >= b.length) return unveraendert(b, false); // kein Bildende gefunden
      teile.push(seg, b.subarray(start, i));
      continue;
    }
    if (m === 0xe0) {
      if (beginnt(seg, 4, "JFIF\0") && teile.length === 1) { teile.push(seg); app0 = true; } else entfernt.add("APP0");
    } else if (m === 0xe1) {
      if (beginnt(seg, 4, "Exif\0\0") && nurDrehung(seg.subarray(10))) teile.push(seg);
      else if (beginnt(seg, 4, "Exif\0\0")) { drehung = exifDrehung(seg, 10) ?? drehung; entfernt.add("EXIF"); }
      else entfernt.add(beginnt(seg, 4, "http://ns.adobe.com/xap/1.0/") ? "XMP" : "APP1");
    } else if (m === 0xe2) {
      if (beginnt(seg, 4, "ICC_PROFILE\0")) teile.push(seg); else entfernt.add(beginnt(seg, 4, "MPF\0") ? "MPF" : "APP2");
    } else if (m === 0xee) {
      if (beginnt(seg, 4, "Adobe")) teile.push(seg); else entfernt.add("APP14");
    } else if (m >= 0xe3 && m <= 0xef) entfernt.add(m === 0xed ? "IPTC" : `APP${m - 0xe0}`);
    else if (m === 0xfe) entfernt.add("Kommentar");
    else teile.push(seg);
  }
  if (!ende) return unveraendert(b, false);
  if (i < b.length) entfernt.add("Daten nach Bildende");
  if (!entfernt.size) return unveraendert(b, true);
  if (drehung && drehung !== 1) {
    const kopf = Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0", "latin1")]);
    teile.splice(app0 ? 2 : 1, 0, kopf, drehungTiff(drehung));
  }
  return { inhalt: Buffer.concat(teile), entfernt: [...entfernt], vollstaendig: true };
}

const PNG_BEHALTEN = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "pHYs", "bKGD", "acTL", "fcTL", "fdAT", "cICP", "mDCV", "cLLI"]);

function pngBereinigen(b: Buffer): Bereinigt {
  const teile: Buffer[] = [b.subarray(0, 8)];
  const entfernt = new Set<string>();
  let i = 8, ende = false, drehung: number | null = null;
  while (i + 12 <= b.length) {
    const len = u32be(b, i), typ = text(b, i + 4, 4);
    if (i + 12 + len > b.length) return unveraendert(b, false);
    const stueck = b.subarray(i, i + 12 + len);
    i += 12 + len;
    if (typ === "eXIf") drehung = exifDrehung(stueck.subarray(8, 8 + len), 0) ?? drehung;
    if (PNG_BEHALTEN.has(typ) || (typ === "eXIf" && nurDrehung(stueck.subarray(8, 8 + len)))) teile.push(stueck); else entfernt.add(typ);
    if (typ === "IEND") { ende = true; break; }
  }
  if (!ende) return unveraendert(b, false);
  if (i < b.length) entfernt.add("Daten nach Bildende");
  if (!entfernt.size) return unveraendert(b, true);
  if (drehung && drehung !== 1) {
    // eXIf muss vor den Bilddaten (IDAT) stehen: direkt nach IHDR einfügen
    const tiff = drehungTiff(drehung), stueck = Buffer.alloc(12 + tiff.length);
    stueck.writeUInt32BE(tiff.length, 0);
    stueck.write("eXIf", 4, "latin1");
    tiff.copy(stueck, 8);
    stueck.writeUInt32BE(crc32(stueck.subarray(4, 8 + tiff.length)), 8 + tiff.length);
    teile.splice(2, 0, stueck);
  }
  return { inhalt: Buffer.concat(teile), entfernt: [...entfernt], vollstaendig: true };
}

function webpBereinigen(b: Buffer): Bereinigt {
  const gesamt = u32le(b, 4) + 8;
  if (gesamt > b.length || gesamt < 20) return unveraendert(b, false);
  const teile: Buffer[] = [];
  const entfernt = new Set<string>();
  let i = 12, vp8x: Buffer | null = null, drehung: number | null = null, exifBleibt = false;
  while (i + 8 <= gesamt) {
    const typ = text(b, i, 4), len = u32le(b, i + 4), voll = 8 + len + (len & 1);
    if (i + 8 + len > gesamt) return unveraendert(b, false);
    const stueck = Buffer.from(b.subarray(i, Math.min(i + voll, gesamt)));
    i += voll;
    if (typ === "EXIF" && nurDrehung(stueck.subarray(8, 8 + len))) { teile.push(stueck); exifBleibt = true; continue; }
    if (typ === "EXIF") drehung = exifDrehung(stueck, beginnt(stueck, 8, "Exif\0\0") ? 14 : 8) ?? drehung;
    if (typ === "EXIF" || typ === "XMP ") { entfernt.add(typ.trim()); continue; }
    if (typ === "VP8X") vp8x = stueck;
    teile.push(stueck);
  }
  if (gesamt < b.length) entfernt.add("Daten nach Bildende");
  if (!entfernt.size) return unveraendert(b, true);
  if (vp8x) vp8x[8] = (vp8x[8] & ~0x0c) | (exifBleibt ? 0x08 : 0); // Kennzeichen "hat EXIF" (0x08) / "hat XMP" (0x04)
  if (vp8x && !exifBleibt && drehung && drehung !== 1) {
    // Drehung behalten: kleiner EXIF-Block ans Ende (dort erwartet ihn das WebP-Format), Kennzeichen wieder setzen
    const tiff = drehungTiff(drehung), stueck = Buffer.alloc(8 + tiff.length);
    stueck.write("EXIF", 0, "latin1");
    stueck.writeUInt32LE(tiff.length, 4);
    tiff.copy(stueck, 8);
    teile.push(stueck);
    vp8x[8] |= 0x08;
  }
  const daten = Buffer.concat(teile);
  const kopf = Buffer.alloc(12);
  kopf.write("RIFF", 0, "latin1");
  kopf.writeUInt32LE(daten.length + 4, 4);
  kopf.write("WEBP", 8, "latin1");
  return { inhalt: Buffer.concat([kopf, daten]), entfernt: [...entfernt], vollstaendig: true };
}

/** Größe 0/4/8 Byte als Zahl lesen (ISO-Boxen). */
const zahl = (b: Uint8Array, i: number, n: number) => (n === 0 ? 0 : n === 4 ? u32be(b, i) : n === 8 ? u32be(b, i) * 2 ** 32 + u32be(b, i + 4) : NaN);

function heicBereinigen(b: Buffer): Bereinigt {
  const m = heicMeta(b);
  const iinf = m?.liste.find((x) => x.typ === "iinf");
  const iloc = m?.liste.find((x) => x.typ === "iloc");
  if (!m || !iinf || !iloc) return unveraendert(b, false);

  // 1. Welche Einträge sind Exif bzw. XMP?
  const ziele = new Map<number, "EXIF" | "XMP">();
  const iv = b[iinf.inhalt];
  for (const e of boxen(b, iinf.inhalt + 4 + (iv === 0 ? 2 : 4), iinf.ende) ?? []) {
    if (e.typ !== "infe") continue;
    const v = b[e.inhalt];
    if (v < 2) continue;
    let p = e.inhalt + 4;
    const id = v === 2 ? u16be(b, p) : u32be(b, p);
    p += (v === 2 ? 2 : 4) + 2;
    const art = text(b, p, 4);
    p += 4;
    if (art === "Exif") ziele.set(id, "EXIF");
    else if (art === "mime") {
      while (p < e.ende && b[p] !== 0) p++; // Name überspringen
      const s = ++p;
      while (p < e.ende && b[p] !== 0) p++;
      if (text(b, s, p - s) === "application/rdf+xml") ziele.set(id, "XMP");
    }
  }
  if (!ziele.size) return unveraendert(b, true);

  // 2. Wo liegen diese Einträge in der Datei? (iloc)
  const v = b[iloc.inhalt];
  let p = iloc.inhalt + 4;
  const offGr = b[p] >> 4, lenGr = b[p] & 15, basisGr = b[p + 1] >> 4, indexGr = v === 1 || v === 2 ? b[p + 1] & 15 : 0;
  p += 2;
  const anzahl = v < 2 ? u16be(b, p) : u32be(b, p);
  p += v < 2 ? 2 : 4;
  const kopie = Buffer.from(b);
  const entfernt = new Set<string>();
  let vollstaendig = true;
  for (let k = 0; k < anzahl; k++) {
    if (p + 16 > iloc.ende) return unveraendert(b, false);
    const id = v < 2 ? u16be(b, p) : u32be(b, p);
    p += v < 2 ? 2 : 4;
    let methode = 0;
    if (v === 1 || v === 2) { methode = u16be(b, p) & 15; p += 2; }
    const ref = u16be(b, p); p += 2;
    const basis = zahl(b, p, basisGr); p += basisGr;
    const n = u16be(b, p); p += 2;
    const stuecke: [number, number][] = [];
    for (let j = 0; j < n; j++) {
      p += indexGr;
      const off = zahl(b, p, offGr); p += offGr;
      const len = zahl(b, p, lenGr); p += lenGr;
      stuecke.push([basis + off, len]);
    }
    if (p > iloc.ende) return unveraendert(b, false);
    const art = ziele.get(id);
    if (!art) continue;
    if (methode !== 0 || ref !== 0 || !stuecke.length || stuecke.some(([o, l]) => !Number.isSafeInteger(o) || !l || o + l > b.length)) { vollstaendig = false; continue; }
    // Sicherheitsprüfung: Nur überschreiben, was wirklich wie Exif/XMP aussieht – sonst lieber nichts anfassen.
    const [o, l] = stuecke[0];
    const passt = art === "EXIF"
      ? l >= 12 && (() => { const t = o + 4 + u32be(b, o); return t + 4 <= b.length && (beginnt(b, t, "II*\0") || beginnt(b, t, "MM\0*")); })()
      : /^(\xEF\xBB\xBF)?\s*<(\?xpacket|x:xmpmeta)/.test(text(b, o, Math.min(l, 64)));
    if (!passt) { vollstaendig = false; continue; }
    for (const [so, sl] of stuecke) kopie.fill(art === "EXIF" ? 0 : 0x20, so, so + sl);
    entfernt.add(art);
  }
  return entfernt.size ? { inhalt: kopie, entfernt: [...entfernt], vollstaendig } : unveraendert(b, vollstaendig);
}

/** Metadaten (GPS, Gerät, Aufnahmezeit …) aus einem Foto entfernen. Andere Dateien bleiben unverändert. */
export function metadatenEntfernen(b: Buffer): Bereinigt {
  try {
    switch (bildart(b)) {
      case "jpeg": return jpegBereinigen(b);
      case "png": return pngBereinigen(b);
      case "webp": return webpBereinigen(b);
      case "heic": return heicBereinigen(b);
      default: return unveraendert(b, true);
    }
  } catch {
    return unveraendert(b, false);
  }
}
