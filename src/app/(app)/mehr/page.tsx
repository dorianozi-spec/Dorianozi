import Link from "next/link";
import { requireBenutzer } from "@/lib/auth";
import { menue } from "@/lib/menue";
import { abmeldenAktion } from "../../login/actions";

export default async function Mehr() {
  const b = await requireBenutzer();
  const punkte = menue(b.rolle).filter((p) => !p.handy);
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Alle Bereiche</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {punkte.map((p) => (
          <Link key={p.href} href={p.href} className="karte flex flex-col items-start gap-2 hover:border-oz-500">
            <span className="text-2xl">{p.icon}</span><span className="font-medium">{p.text}</span>
          </Link>
        ))}
      </div>
      <form action={abmeldenAktion} className="mt-6"><button className="btn-zweit w-full">Abmelden ({b.name})</button></form>
    </>
  );
}
