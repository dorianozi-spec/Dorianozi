import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { getSitzung } from "@/lib/auth";
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { generateSecret, otpauthUrl } from "@/lib/totp";
import { Formular, Absenden } from "@/components/formular";
import { zweiFaktorAktivieren } from "../actions";
import { LoginHuelle } from "../huelle";

export default async function ZweiFaktorEinrichten() {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (s.benutzer.totpAktiv) redirect(s.zweiFaktorOk ? "/" : "/login/code");

  let secret = decrypt(s.benutzer.totpSecret);
  if (!secret) {
    secret = generateSecret();
    await db.benutzer.update({ where: { id: s.benutzer.id }, data: { totpSecret: encrypt(secret) } });
  }
  const url = otpauthUrl(secret, s.benutzer.email, process.env.TOTP_ISSUER ?? "OZ Kälte CRM");
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });

  return (
    <LoginHuelle titel="Zwei-Faktor-Schutz einrichten">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-slate-700">
        <li>Auf dem Handy eine Authenticator-App öffnen (z. B. Microsoft Authenticator oder Google Authenticator).</li>
        <li>„Konto hinzufügen“ wählen und diesen QR-Code scannen.</li>
        <li>Den 6-stelligen Code unten eingeben.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="QR-Code für die Authenticator-App" className="mx-auto mb-3 rounded-lg border" width={220} height={220} />
      <p className="mb-4 break-all text-center font-mono text-xs text-slate-500">Manuell: {secret}</p>
      <Formular action={zweiFaktorAktivieren}>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" required
          className="feld text-center text-2xl tracking-[0.4em]" placeholder="000000" />
        <Absenden className="btn-primaer w-full">Aktivieren</Absenden>
      </Formular>
    </LoginHuelle>
  );
}
