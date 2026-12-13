"use client";
import Link from "next/link";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

export type Dublette = { id: string; text: string; grund: string };
export type FormZustand = { fehler?: string; ok?: string; dubletten?: Dublette[] } | undefined;

const Laeuft = createContext<boolean | null>(null);

/**
 * Formular für Server-Aktionen. Eingaben bleiben bei einem Fehler stehen (kein automatisches Leeren),
 * nach Erfolg wird das Formular geleert. Zeigt Fehler, Erfolg und mögliche Dubletten an.
 */
export function Formular({
  action,
  children,
  className,
}: {
  action: (prev: FormZustand, fd: FormData) => Promise<FormZustand>;
  children: React.ReactNode;
  className?: string;
}) {
  const [zustand, formAction, laeuft] = useActionState(action, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (zustand?.ok) form.current?.reset(); }, [zustand]);
  return (
    <Laeuft.Provider value={laeuft}>
      <form
        ref={form}
        action={formAction}
        onSubmit={(e) => {
          // Selbst absenden statt über "action": React würde sonst alle Felder leeren, auch bei einem Fehler.
          e.preventDefault();
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => formAction(fd));
        }}
        className={className ?? "space-y-4"}
      >
        {zustand?.fehler && <div role="alert" className="hinweis-gefahr col-span-full basis-full">{zustand.fehler}</div>}
        {zustand?.ok && <div role="status" className="hinweis-ok col-span-full basis-full">{zustand.ok}</div>}
        {zustand?.dubletten && zustand.dubletten.length > 0 && (
          <div role="alert" className="hinweis-warnung col-span-full basis-full space-y-2">
            <div className="font-semibold">Diesen Kunden gibt es vielleicht schon</div>
            <ul className="space-y-1">
              {zustand.dubletten.map((d) => (
                <li key={d.id}><Link href={`/kunden/${d.id}`} className="font-semibold underline">{d.text}</Link> <span className="text-sm">({d.grund})</span></li>
              ))}
            </ul>
            <p className="text-sm">Bitte prüfen. Wenn es ein anderer Kunde ist:</p>
            <button type="submit" name="trotzdem" value="1" className="btn-zweit btn-klein">Trotzdem neu anlegen</button>
          </div>
        )}
        {children}
      </form>
    </Laeuft.Provider>
  );
}

export function Absenden({ children, className }: { children: React.ReactNode; className?: string }) {
  const kontext = useContext(Laeuft);
  const { pending } = useFormStatus();
  const laeuft = kontext ?? pending;
  return (
    <button type="submit" disabled={laeuft} aria-busy={laeuft || undefined} className={className ?? "btn-primaer"}>
      {laeuft ? "Bitte warten …" : children}
    </button>
  );
}

export function LoeschenKnopf({ action, frage, children }: { action: () => Promise<void>; frage: string; children: React.ReactNode }) {
  return (
    <form
      action={action}
      data-kein-warnen
      onSubmit={(e) => {
        if (!confirm(frage)) e.preventDefault();
      }}
    >
      <button type="submit" className="btn-gefahr">{children}</button>
    </form>
  );
}
