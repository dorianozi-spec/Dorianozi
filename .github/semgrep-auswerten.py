"""Wertet den Semgrep-Bericht aus: ERROR-Funde stoppen die Pipeline, außer sie stehen geprüft in
.github/semgrep-akzeptiert.txt. Gibt nur Regel, Datei und Zeile aus (keine Code-Ausschnitte)."""
import fnmatch, json, sys

bericht, liste = sys.argv[1], sys.argv[2]
akzeptiert = []
for zeile in open(liste, encoding="utf-8"):
    zeile = zeile.split("#", 1)[0].strip()
    if zeile:
        regel, pfad = zeile.split()[:2]
        akzeptiert.append((regel, pfad))

daten = json.load(open(bericht, encoding="utf-8"))
offen, bekannt = [], 0
for f in daten.get("results", []):
    stufe = f["extra"].get("severity", "")
    regel = f["check_id"].split(".")[-1]
    pfad = f["path"].lstrip("./")
    if any(regel == r and fnmatch.fnmatch(pfad, p) for r, p in akzeptiert):
        bekannt += 1
        continue
    if stufe == "ERROR":
        offen.append(f"{regel}  {pfad}:{f['start']['line']}")
    elif stufe == "WARNING":
        print(f"Warnung: {regel}  {pfad}:{f['start']['line']}")

print(f"{len(daten.get('results', []))} Funde gesamt, {bekannt} geprüft akzeptiert, {len(offen)} offen mit Stufe ERROR.")
for o in offen:
    print("OFFEN: " + o)
if daten.get("errors"):
    print(f"Hinweis: {len(daten['errors'])} Dateien/Regeln konnten nicht ausgewertet werden.")
sys.exit(1 if offen else 0)
