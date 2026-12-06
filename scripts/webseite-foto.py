#!/usr/bin/env python3
"""Foto für die Webseite aufbereiten: zuschneiden, verkleinern, als WebP speichern, Metadaten entfernen.

Aufruf:  python3 scripts/webseite-foto.py <eingabe.jpg|png|heic…> <grundname> <verhältnis z. B. 4/3> <zielordner>
Ergebnis: <zielordner>/<grundname>-480, -800, -1200 jeweils als .avif und .webp

- dreht Handyfotos richtig herum (EXIF-Ausrichtung) und entfernt danach ALLE Metadaten
  (auch GPS-Standort, Kameramodell, Aufnahmezeit)
- schneidet mittig auf das Seitenverhältnis der Bildstelle zu
- AVIF (Qualität 50) für moderne Browser, WebP (Qualität 72) als Rückfall:
  kaum sichtbarer Unterschied, sehr kleine Dateien (meist 15 bis 90 KB)
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps

BREITEN = (480, 800, 1200)

def main():
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    eingabe, name, verh, ziel = sys.argv[1:]
    w, h = (int(x) for x in verh.split("/"))
    ziel = Path(ziel); ziel.mkdir(parents=True, exist_ok=True)
    bild = ImageOps.exif_transpose(Image.open(eingabe)).convert("RGB")
    # mittig auf das Seitenverhältnis zuschneiden
    soll = w / h
    bw, bh = bild.size
    if bw / bh > soll:
        neu_b = round(bh * soll); links = (bw - neu_b) // 2
        bild = bild.crop((links, 0, links + neu_b, bh))
    else:
        neu_h = round(bw / soll); oben = (bh - neu_h) // 2
        bild = bild.crop((0, oben, bw, oben + neu_h))
    for breite in BREITEN:
        if bild.width < breite:
            print(f"Hinweis: Foto ist nur {bild.width} px breit, {breite} px wird hochgerechnet")
        klein = bild.resize((breite, round(breite * h / w)), Image.LANCZOS)
        # ohne exif=..., also ohne Metadaten
        for art, optionen in (("avif", dict(quality=50, speed=4)), ("webp", dict(quality=72, method=6))):
            datei = ziel / f"{name}-{breite}.{art}"
            klein.save(datei, art.upper(), **optionen)
            print(f"{datei.name}: {klein.width}x{klein.height}, {datei.stat().st_size // 1024} KB")

if __name__ == "__main__":
    main()
