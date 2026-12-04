import { redirect } from "next/navigation";
import { getSitzung } from "@/lib/auth";
import { Formular, Absenden } from "@/components/formular";
import { codePruefen } from "../actions";
import { LoginHuelle } from "../huelle";

export default async function CodeSeite() {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (!s.benutzer.totpAktiv) redirect("/login/zwei-faktor-einrichten");
  if (s.zweiFaktorOk) redirect("/");
  return (
    <LoginHuelle titel="Sicherheitscode">
      <p className="mb-4 text-slate-600">Bitte den 6-stelligen Code aus Ihrer Authenticator-App eingeben.</p>
      <Formular action={codePruefen}>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus
          className="feld text-center text-2xl tracking-[0.4em]" placeholder="000000" />
        <Absenden className="btn-primaer w-full">Anmelden</Absenden>
      </Formular>
    </LoginHuelle>
  );
}
