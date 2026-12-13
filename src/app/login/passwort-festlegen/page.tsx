import { redirect } from "next/navigation";
import { getSitzung } from "@/lib/auth";
import { PASSWORT_MIN } from "@/lib/passwort";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { passwortFestlegen } from "../actions";
import { LoginHuelle } from "../huelle";

// Nach Passwort + 2FA: Startpasswort vom Admin durch ein eigenes ersetzen (vorher kein Zugang zum CRM).
export default async function PasswortFestlegen() {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (!s.zweiFaktorOk) redirect(s.benutzer.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
  if (!s.benutzer.mussPasswortAendern) redirect("/");
  return (
    <LoginHuelle titel="Eigenes Passwort festlegen">
      <p className="mb-4 text-slate-600">
        Sie haben ein Startpasswort bekommen. Bitte legen Sie jetzt ein eigenes fest, das nur Sie kennen.
        Mindestens {PASSWORT_MIN} Zeichen. Gut merkbar und sicher: drei, vier zufällige Wörter.
      </p>
      <Formular action={passwortFestlegen}>
        <Feld name="alt" label="Startpasswort" typ="password" pflicht autoComplete="current-password" />
        <Feld name="neu" label="Neues Passwort" typ="password" pflicht autoComplete="new-password" />
        <Feld name="neu2" label="Neues Passwort wiederholen" typ="password" pflicht autoComplete="new-password" />
        <Absenden className="btn-primaer w-full">Passwort speichern</Absenden>
      </Formular>
    </LoginHuelle>
  );
}
