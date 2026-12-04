import { db } from "./db";

export async function protokoll(benutzerId: string | null, aktion: string, objekt: string, objektId?: string, details?: string) {
  await db.protokoll.create({ data: { benutzerId, aktion, objekt, objektId, details } });
}
