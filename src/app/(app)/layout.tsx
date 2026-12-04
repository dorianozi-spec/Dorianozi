import { requireBenutzer } from "@/lib/auth";
import { ROLLE_TEXT } from "@/lib/format";
import { Navigation } from "@/components/navigation";
import { abmeldenAktion } from "../login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const b = await requireBenutzer();
  const punkte = [
    { href: "/", text: "Übersicht", icon: "▦" },
    { href: "/kunden", text: "Kunden", icon: "👥" },
    { href: "/anlagen", text: "Anlagen", icon: "❄" },
    { href: "/protokolle", text: "Protokolle", icon: "📋" },
    ...(b.rolle !== "MONTEUR" ? [{ href: "/material", text: "Material", icon: "🧰", nurDesktop: true }] : []),
    ...(b.rolle === "ADMIN" ? [{ href: "/benutzer", text: "Benutzer", icon: "🔑", nurDesktop: true }] : []),
    { href: "/einstellungen", text: "Konto", icon: "⚙" },
  ];
  return (
    <div className="min-h-screen">
      <Navigation punkte={punkte} name={b.name} rolle={ROLLE_TEXT[b.rolle]} abmelden={abmeldenAktion} />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 md:ml-64 md:px-8 md:pb-10">{children}</main>
    </div>
  );
}
