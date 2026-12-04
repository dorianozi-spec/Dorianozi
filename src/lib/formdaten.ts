export function text(fd: FormData, name: string): string | null {
  const v = fd.get(name);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t.slice(0, 5000);
}

export function zahl(fd: FormData, name: string): number | null {
  const t = text(fd, name);
  if (t === null) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function ganzzahl(fd: FormData, name: string): number | null {
  const n = zahl(fd, name);
  return n === null ? null : Math.round(n);
}

export function datum(fd: FormData, name: string): Date | null {
  const t = text(fd, name);
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function haken(fd: FormData, name: string): boolean {
  return fd.get(name) === "on";
}
