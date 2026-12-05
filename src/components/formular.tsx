"use client";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

export type FormZustand = { fehler?: string; ok?: string } | undefined;

export function Formular({
  action,
  children,
  className,
}: {
  action: (prev: FormZustand, fd: FormData) => Promise<FormZustand>;
  children: React.ReactNode;
  className?: string;
}) {
  const [zustand, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className ?? "space-y-4"}>
      {zustand?.fehler && <div className="col-span-full basis-full rounded-lg bg-red-50 p-3 text-red-800">{zustand.fehler}</div>}
      {zustand?.ok && <div className="col-span-full basis-full rounded-lg bg-emerald-50 p-3 text-emerald-800">{zustand.ok}</div>}
      {children}
    </form>
  );
}

export function Absenden({ children, className }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className ?? "btn-primaer"}>
      {pending ? "Bitte warten …" : children}
    </button>
  );
}

export function LoeschenKnopf({ action, frage, children }: { action: () => Promise<void>; frage: string; children: React.ReactNode }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(frage)) e.preventDefault();
      }}
    >
      <button type="submit" className="btn-gefahr">{children}</button>
    </form>
  );
}
