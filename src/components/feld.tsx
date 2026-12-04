type Props = {
  name: string;
  label: string;
  wert?: string | number | null;
  typ?: string;
  pflicht?: boolean;
  hinweis?: string;
  schritt?: string;
  liste?: string;
  autoComplete?: string;
};

export function Feld({ name, label, wert, typ = "text", pflicht, hinweis, schritt, liste, autoComplete }: Props) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {pflicht && <span className="text-red-600"> *</span>}
      </span>
      <input
        name={name}
        type={typ}
        defaultValue={wert ?? ""}
        required={pflicht}
        step={schritt}
        list={liste}
        autoComplete={autoComplete ?? "off"}
        className="feld"
      />
      {hinweis && <span className="mt-1 block text-xs text-slate-500">{hinweis}</span>}
    </label>
  );
}

export function Textfeld({ name, label, wert, hinweis }: { name: string; label: string; wert?: string | null; hinweis?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <textarea name={name} defaultValue={wert ?? ""} rows={3} className="feld" />
      {hinweis && <span className="mt-1 block text-xs text-slate-500">{hinweis}</span>}
    </label>
  );
}

export function Auswahl({ name, label, wert, optionen }: { name: string; label: string; wert?: string; optionen: [string, string][] }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select name={name} defaultValue={wert} className="feld">
        {optionen.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </label>
  );
}

export function Haken({ name, label, wert, hinweis }: { name: string; label: string; wert?: boolean; hinweis?: string }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
      <input type="checkbox" name={name} defaultChecked={wert} className="mt-1 h-5 w-5" />
      <span>
        <span className="font-medium">{label}</span>
        {hinweis && <span className="block text-xs text-slate-500">{hinweis}</span>}
      </span>
    </label>
  );
}
