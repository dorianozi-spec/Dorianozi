// Erzeugt das Schlüsselpaar für Threema Gateway (Ende-zu-Ende-Modus). Auf dem Server ausführen:
//   docker compose exec app node node_modules/tsx/dist/cli.mjs scripts/threema-schluessel.ts
// Den ÖFFENTLICHEN Schlüssel bei gateway.threema.ch hinterlegen, den PRIVATEN nur in /opt/oz-crm/.env
// als THREEMA_PRIVATE_KEY eintragen. Nicht per Mail oder Chat verschicken.
import nacl from "tweetnacl";

const paar = nacl.box.keyPair();
const h = (b: Uint8Array) => Buffer.from(b).toString("hex");
console.log(`Öffentlicher Schlüssel (für gateway.threema.ch):  ${h(paar.publicKey)}`);
console.log(`Privater Schlüssel (nur in die .env):            THREEMA_PRIVATE_KEY="${h(paar.secretKey)}"`);
