// Sicherheit › Datenschutz: nur für den Chef. Jede Unterseite prüft das zusätzlich selbst.
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { DatenschutzMenue } from "./menue";

export default async function DatenschutzLayout({ children }: { children: React.ReactNode }) {
  await requireBenutzer(NUR_ADMIN);
  return (
    <>
      <DatenschutzMenue />
      {children}
    </>
  );
}
