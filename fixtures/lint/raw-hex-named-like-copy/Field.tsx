// lint-negative: raw-hex-named-like-copy. The planted fault is the default of the parameter named
// `placeholder`: an identifier named like a text attribute is a value like any other.
export function Field({ label, placeholder = "#0e5a36" }: { label: string; placeholder?: string }) {
  return (
    <label className="field">
      {label}
      <input className="field-input" placeholder={placeholder} />
    </label>
  );
}
