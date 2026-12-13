// Hinweis, wenn ein Löschen wegen gesetzlicher Aufbewahrungspflicht verweigert wurde (?loeschen=gesperrt&bis=JJJJ-MM-TT).
export function LoeschSperreHinweis({ p, was }: { p: { loeschen?: string; bis?: string }; was: "fgas" | "zeiten" }) {
  if (p.loeschen !== "gesperrt") return null;
  const bis = p.bis && /^\d{4}-\d{2}-\d{2}$/.test(p.bis) ? new Date(`${p.bis}T12:00:00Z`).toLocaleDateString("de-DE") : null;
  return (
    <div role="alert" className="hinweis-warnung mb-4">
      <strong>Löschen nicht möglich.</strong>{" "}
      {was === "fgas"
        ? "Hier hängen Prüf- und Wartungsprotokolle bzw. Logbuch-Einträge, die nach der F-Gas-Verordnung (Art. 7 VO (EU) 2024/573) mindestens 5 Jahre aufbewahrt werden müssen."
        : "Für diesen Mitarbeiter gibt es Arbeitszeiten, die nach § 16 Abs. 2 ArbZG mindestens 2 Jahre aufbewahrt werden müssen."}
      {bis && ` Löschen ist ab ${bis} möglich.`} Bei ausgeschiedenen Mitarbeitern genügt bis dahin „Aktiv“ abzuwählen.
    </div>
  );
}
