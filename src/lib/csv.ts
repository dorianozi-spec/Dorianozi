// CSV-Zellen für Excel/LibreOffice (Semikolon-getrennt).
// Schutz gegen "CSV-Injection": Beginnt ein Text mit = + - @ (oder Tab/Zeilenumbruch), würde Excel ihn
// als Formel ausführen, z. B. einen Lieferantennamen "=HYPERLINK(...)" aus einer präparierten Rechnung.
// Solchen Texten wird ein Apostroph vorangestellt (Empfehlung OWASP). Nur für Text, nicht für Zahlen.
export function csvText(v: string | null | undefined): string {
  let s = (v ?? "").replace(/\r\n?|\n/g, " ");
  if (/^[=+\-@\t\r＝＋－＠]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
