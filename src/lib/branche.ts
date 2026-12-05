// Orientierungswerte für den Branchenvergleich – nur veröffentlichte Werte mit Quelle und Stand.
// Bitte jährlich prüfen und anpassen.

export const BRANCHE_STUNDENSATZ = {
  von: 60, bis: 90,
  text: "Übliche Kunden-Stundensätze Kälte-/Klimatechnik, netto",
  quelle: "Clean-Invoice Handwerker-Kostenindex (Datenstand Februar 2026)",
  url: "https://www.clean-invoice.com/kostenindex",
};

export type Vergleich = { thema: string; wert: string; hinweis?: string; quelle: string; url: string };

export const BRANCHE_WERTE: Vergleich[] = [
  { thema: "Tariflohn Facharbeiter SHK", wert: "z. B. 19,30 €/h", hinweis: "Niedersachsen, Lohngruppe 3, ab 01.01.2026. Je Bundesland verschieden; Kälteanlagenbauer haben eigene Tarife (NI/ST: +2,6 % ab 01.01.2026).", quelle: "IG Metall, Tariftabelle SHK (Juli 2026) und Tarifergebnis Kälteanlagenbau NI/ST 2025", url: "https://www.igmetall.de/dam/jcr:ed2a6606-d983-4751-b4b6-bf19e24127ae/20260724_Sanit%C3%A4r_Heizung_Klima_Loehne_Gehaelter_Meister_Azubis_AZ_Urlaub_SZ_VWL.adf1e40847c186f6017afd60e6366dca.pdf" },
  { thema: "Urlaub laut Tarif", wert: "30 Arbeitstage", hinweis: "Wochenarbeitszeit im SHK-Tarif je nach Land 36–38 Stunden.", quelle: "IG Metall, Tariftabelle SHK (Juli 2026)", url: "https://www.igmetall.de/dam/jcr:ed2a6606-d983-4751-b4b6-bf19e24127ae/20260724_Sanit%C3%A4r_Heizung_Klima_Loehne_Gehaelter_Meister_Azubis_AZ_Urlaub_SZ_VWL.adf1e40847c186f6017afd60e6366dca.pdf" },
  { thema: "Sozialversicherung gesamt", wert: "42,5 % (AG ≈ die Hälfte)", hinweis: "RV 18,6 %, KV 14,6 % + Ø 2,9 % Zusatzbeitrag, PV 3,4 %, AV 2,6 % (Jahresbeginn 2025). Tendenz steigend.", quelle: "ifh Göttingen, Forschungsbericht 35 (2025)", url: "https://ifh.wiwi.uni-goettingen.de/site/assets/files/11609/ifh-fb_35_2025.pdf" },
  { thema: "Personalkosten-Quote Kälte-/Klimatechnik", wert: "35,3 % vom Umsatz", hinweis: "Durchschnitt aller Handwerksbetriebe 37,4 %; Betriebe mit 2–4 Beschäftigten ca. 36 %.", quelle: "ZDH-Strukturumfrage 2025, ausgewertet vom ifh Göttingen", url: "https://ifh.wiwi.uni-goettingen.de/site/assets/files/11609/ifh-fb_35_2025.pdf" },
];

export const OHNE_BRANCHENWERT = "Für Produktivquote, Gemeinkosten und Wagnis & Gewinn gibt es keine verlässlich veröffentlichten Durchschnittswerte für Kälte-/Klimabetriebe. Gute Quellen dafür: Ihre eigene BWA, die Zeiterfassung im CRM und die kostenlose Betriebsberatung Ihrer Handwerkskammer.";
