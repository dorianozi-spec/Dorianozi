
export const dynamic = "force-dynamic";
export default function Danke() {
  const firma = process.env.FIRMA_NAME || "OZ Kälte & Klimatechnik";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="karte max-w-md text-center">
        <img src="/logo-hell.png" alt={firma} className="mx-auto mb-4 h-12 w-auto" />
        <div className="mb-2 text-4xl">✓</div>
        <h1 className="text-xl font-semibold">Vielen Dank für Ihre Anfrage!</h1>
        <p className="mt-2 text-slate-600">Wir haben Ihre Nachricht erhalten und melden uns schnellstmöglich bei Ihnen.</p>
      </div>
    </main>
  );
}
