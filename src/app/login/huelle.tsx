export function LoginHuelle({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-hell.png" alt="OZ Kälte & Klimatechnik" className="h-14 w-auto" />
          <div className="text-sm text-slate-500">Kunden- und Anlagenverwaltung</div>
        </div>
        <div className="karte">
          <h1 className="mb-4 text-xl font-semibold">{titel}</h1>
          {children}
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">Daten verschlüsselt auf eigenem Server in Deutschland</p>
      </div>
    </main>
  );
}
