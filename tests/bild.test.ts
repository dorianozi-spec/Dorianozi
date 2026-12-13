// Fotos: Pixelgrenze (Pixel-Flut) und Entfernen von Metadaten (GPS, Gerät, Kommentare) – ASVS 5.2.6, 14.2.8.
// Die Testbilder in tests/bilder/ sind synthetisch (Farbflächen/Zufallspixel, GPS = Berlin Mitte als Platzhalter).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bildart, bildMasse, bildZuGross, MAX_PIXEL, metadatenEntfernen } from "../src/lib/bild-bereinigen";
import { inhaltPasst } from "../src/lib/datei-pruefen";

const bild = (n: string) => readFileSync(path.join(import.meta.dirname, "bilder", n));
const GEHEIM = /GEHEIM|TestKamera|Modell X|xpacket/;
// sharp liegt als optionale Abhängigkeit von Next bei; fehlt es, entfallen nur die Dekodier-Vergleiche
const sharp = await import("sharp").then((m) => m.default).catch(() => null);

async function gleichePixel(a: Buffer, b: Buffer) {
  if (!sharp) return;
  const [pa, pb] = await Promise.all([sharp(a).raw().toBuffer(), sharp(b).raw().toBuffer()]);
  expect(pb.equals(pa)).toBe(true);
}
async function drehung(b: Buffer) {
  return sharp ? (await sharp(b).metadata()).orientation : undefined;
}

describe("Metadaten entfernen", () => {
  for (const [datei, erwartet] of [
    ["mit-exif.jpg", ["EXIF", "XMP", "Kommentar"]],
    ["progressiv.jpg", ["EXIF"]],
    ["restart.jpg", ["EXIF"]],
    ["mpf.jpg", ["MPF", "EXIF", "Daten nach Bildende"]],
    ["mit-text.png", ["tEXt", "eXIf"]],
    ["mit-exif.webp", ["EXIF", "XMP"]],
  ] as const) {
    it(`${datei}: entfernt ${erwartet.join(", ")}, Bild bleibt gleich, Drehung bleibt`, async () => {
      const vor = bild(datei);
      expect(GEHEIM.test(vor.toString("latin1"))).toBe(true);
      const r = metadatenEntfernen(vor);
      expect(r.vollstaendig).toBe(true);
      expect([...r.entfernt].sort()).toEqual([...erwartet].sort());
      expect(GEHEIM.test(r.inhalt.toString("latin1"))).toBe(false);
      expect(r.inhalt.includes(Buffer.from([0x88, 0x25]))).toBe(false); // kein GPS-Verweis (Tag 0x8825, big endian)
      expect(r.inhalt.includes(Buffer.from([0x25, 0x88]))).toBe(false); // … und little endian
      expect(bildMasse(r.inhalt)).toEqual(bildMasse(vor));
      await gleichePixel(vor, r.inhalt);
      expect(await drehung(r.inhalt)).toBe(await drehung(vor));
      // Zweiter Durchlauf ändert nichts mehr
      const nochmal = metadatenEntfernen(r.inhalt);
      expect(nochmal.entfernt).toEqual([]);
      expect(nochmal.inhalt.equals(r.inhalt)).toBe(true);
    });
  }

  it("Drehung bleibt als einziger Eintrag erhalten (Hochformat-Foto steht weiter richtig)", () => {
    const r = metadatenEntfernen(bild("mit-exif.jpg")).inhalt;
    const i = r.indexOf(Buffer.from("Exif\0\0MM\0*", "latin1"));
    expect(i).toBeGreaterThan(0);
    expect(r.readUInt16BE(i + 14)).toBe(1); // ein Eintrag
    expect(r.readUInt16BE(i + 16)).toBe(0x0112); // Orientation
    expect(r.readUInt16BE(i + 24)).toBe(6);
  });

  it("HEIC: Exif und XMP werden an Ort und Stelle überschrieben, Aufbau bleibt", () => {
    const vor = bild("mit-exif.heic");
    expect(bildart(vor)).toBe("heic");
    const r = metadatenEntfernen(vor);
    expect(r.vollstaendig).toBe(true);
    expect(r.entfernt.sort()).toEqual(["EXIF", "XMP"]);
    expect(r.inhalt.length).toBe(vor.length);
    expect(GEHEIM.test(r.inhalt.toString("latin1"))).toBe(false);
    expect(r.inhalt.subarray(0, 32).equals(vor.subarray(0, 32))).toBe(true);
    expect(bildMasse(r.inhalt)).toEqual({ breite: 48, hoehe: 32 });
  });

  it("Bild ohne Metadaten bleibt Byte für Byte gleich", () => {
    const vor = bild("ohne.jpg");
    const r = metadatenEntfernen(vor);
    expect(r).toMatchObject({ entfernt: [], vollstaendig: true });
    expect(r.inhalt).toBe(vor);
  });

  it("Andere Dateien (PDF) bleiben unverändert", () => {
    const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");
    expect(metadatenEntfernen(pdf).inhalt).toBe(pdf);
  });

  it("Abgeschnittene oder kaputte Dateien: unverändert zurück, nicht vollständig, kein Absturz", () => {
    for (const n of ["mit-exif.jpg", "mit-text.png", "mit-exif.webp", "mit-exif.heic"]) {
      const kurz = bild(n).subarray(0, 300);
      const r = metadatenEntfernen(kurz);
      expect(r.inhalt).toBe(kurz);
    }
    expect(metadatenEntfernen(bild("mit-exif.jpg").subarray(0, 300)).vollstaendig).toBe(false);
  });

  it("Zufällig veränderte Dateien führen nie zu Absturz oder Endlosschleife", () => {
    let zufall = 42;
    const naechste = () => (zufall = (zufall * 1103515245 + 12345) % 2 ** 31);
    for (const n of ["mit-exif.jpg", "restart.jpg", "mit-text.png", "mit-exif.webp", "mit-exif.heic"]) {
      const basis = bild(n);
      for (let k = 0; k < 300; k++) {
        const b = Buffer.from(basis);
        for (let j = 0; j < 4; j++) b[naechste() % b.length] = naechste() % 256;
        expect(() => { metadatenEntfernen(b); bildMasse(b); bildZuGross(b); }).not.toThrow();
      }
    }
  });
});

describe("Pixelgrenze", () => {
  const png = (w: number, h: number) => {
    const b = Buffer.alloc(33);
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1").copy(b);
    b.writeUInt32BE(13, 8);
    b.write("IHDR", 12, "latin1");
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  const jpeg = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const webp = (w: number, h: number) => {
    const b = Buffer.alloc(30);
    b.write("RIFF", 0, "latin1");
    b.writeUInt32LE(22, 4);
    b.write("WEBPVP8X", 8, "latin1");
    b.writeUInt32LE(10, 16);
    b.writeUIntLE(w - 1, 24, 3);
    b.writeUIntLE(h - 1, 27, 3);
    return b;
  };

  it("liest Breite und Höhe der Testbilder", () => {
    for (const n of ["mit-exif.jpg", "progressiv.jpg", "mit-text.png", "mit-exif.webp"]) expect(bildMasse(bild(n))).toEqual({ breite: 64, hoehe: 40 });
    expect(bildMasse(bild("restart.jpg"))).toEqual({ breite: 48, hoehe: 32 });
  });

  it("normale Fotos (auch 108 Megapixel) gehen durch", () => {
    expect(bildZuGross(bild("mit-exif.jpg"))).toBeNull();
    expect(bildZuGross(jpeg(12000, 9000))).toBeNull();
    expect(bildZuGross(png(4032, 3024))).toBeNull();
  });

  it("Pixel-Flut wird abgelehnt (PNG, JPEG, WebP)", () => {
    expect(bildZuGross(png(60000, 60000))).toMatch(/zu groß \(3600 Megapixel/);
    expect(bildZuGross(jpeg(65535, 65535))).toMatch(/zu groß/);
    expect(bildZuGross(webp(16383, 16383))).toMatch(/zu groß/);
    expect(bildZuGross(png(11000, 11000))).toMatch(/zu groß/); // 121 MP > 120 MP
    expect(MAX_PIXEL).toBe(120_000_000);
  });

  it("Bild ohne lesbare Größe wird abgelehnt, andere Dateien nicht", () => {
    expect(bildZuGross(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9]))).toMatch(/nicht lesbar/);
    expect(bildZuGross(png(0, 100))).toMatch(/nicht lesbar/);
    expect(bildZuGross(Buffer.from("%PDF-1.7"))).toBeNull();
  });

  it("HEIC nur mit HEIF-Kennung (kein umbenanntes Video)", () => {
    expect(inhaltPasst(bild("mit-exif.heic"), "heic")).toBe("image/heic");
    const mp4 = Buffer.from(bild("mit-exif.heic"));
    mp4.write("isom", 8, "latin1");
    expect(inhaltPasst(mp4, "heic")).toBeNull();
  });
});

describe("WebP: eigener Drehungs-Block bleibt mit Kennzeichen erhalten", () => {
  it("XMP wird auch dann entfernt, wenn schon bereinigt wurde", () => {
    const sauber = metadatenEntfernen(bild("mit-exif.webp")).inhalt;
    // XMP-Block wieder anhängen
    const xmp = Buffer.from("<x:xmpmeta>GEHEIMXMP</x:xmpmeta>", "latin1");
    const stueck = Buffer.concat([Buffer.from("XMP ", "latin1"), Buffer.alloc(4), xmp]);
    stueck.writeUInt32LE(xmp.length, 4);
    const neu = Buffer.concat([sauber, stueck]);
    neu.writeUInt32LE(neu.length - 8, 4);
    neu[20] |= 0x04;
    const r = metadatenEntfernen(neu);
    expect(r.entfernt).toEqual(["XMP"]);
    expect(r.inhalt.equals(sauber)).toBe(true);
    expect(r.inhalt[20] & 0x0c).toBe(0x08); // EXIF-Kennzeichen gesetzt, XMP-Kennzeichen weg
  });
});
