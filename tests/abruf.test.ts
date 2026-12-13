// Externe Abrufe folgen keiner Weiterleitung und haben eine Zeitgrenze (ASVS 15.3.2)
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { externAbruf } from "../src/lib/abruf";

let server: Server;
let basis = "";
const angekommen: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    angekommen.push(`${req.url} ${req.headers.authorization ?? ""}`);
    if (req.url === "/umleitung") { res.writeHead(302, { location: "/ziel" }); res.end(); return; }
    if (req.url === "/langsam") { setTimeout(() => res.end("spät"), 2000); return; }
    res.end("ok");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }));

describe("externAbruf", () => {
  it("normale Antwort kommt durch", async () => {
    expect(await (await externAbruf(`${basis}/ok`)).text()).toBe("ok");
  });

  it("Weiterleitung wird abgelehnt, das Ziel nie aufgerufen (Schlüssel bleibt beim Dienst)", async () => {
    await expect(externAbruf(`${basis}/umleitung`, { headers: { authorization: "Bearer test" } })).rejects.toThrow();
    expect(angekommen.some((z) => z.startsWith("/ziel"))).toBe(false);
  });

  it("hängender Dienst bricht nach der Zeitgrenze ab", async () => {
    const start = Date.now();
    await expect(externAbruf(`${basis}/langsam`, {}, 200)).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(1500);
  });
});
