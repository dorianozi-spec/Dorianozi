import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { anmelden } from "./actions";
import { LoginHuelle } from "./huelle";
import { PasskeyAnmelden } from "@/components/passkey";

export default function LoginSeite() {
  return (
    <LoginHuelle titel="Anmelden">
      <Formular action={anmelden}>
        <Feld name="email" label="E-Mail" typ="email" pflicht autoComplete="username" />
        <Feld name="passwort" label="Passwort" typ="password" pflicht autoComplete="current-password" />
        <Absenden className="btn-primaer w-full">Weiter</Absenden>
      </Formular>
      <PasskeyAnmelden />
    </LoginHuelle>
  );
}
