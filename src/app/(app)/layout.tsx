import { Suspense } from "react";
import { requireBenutzer } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { bereicheFuer, handyLeiste } from "@/lib/bereiche";
import { Navigation, BereichReiter } from "@/components/navigation";
import { AenderungsWaechter, NavigationsGedaechtnis } from "@/components/verlauf";
import { abmeldenAktion } from "../login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const b = await requireBenutzer();
  const bereiche = bereicheFuer(b.rolle);
  return (
    <div className="min-h-screen">
      <Navigation bereiche={bereiche} handy={handyLeiste(b.rolle, bereiche)} name={b.name} rolle={ROLLE_TEXT[b.rolle]} abmelden={abmeldenAktion} />
      <div className="lg:pl-60">
        <main id="inhalt" tabIndex={-1} className="mx-auto max-w-7xl px-4 pb-28 pt-5 outline-none sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          <BereichReiter bereiche={bereiche} />
          {children}
        </main>
      </div>
      <Suspense fallback={null}><NavigationsGedaechtnis /></Suspense>
      <AenderungsWaechter />
    </div>
  );
}
