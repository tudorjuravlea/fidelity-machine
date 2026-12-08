// lint-negative: raw-hex-after-capital. The planted fault is the second border colour, written
// after a CSS keyword with a capital letter: a capitalised word before a hex excuses nothing.
export function Card({ title }: { title: string }) {
  return (
    <section className="card" style={{ borderColor: "Transparent #0e5a36" }}>
      <h2 className="card-title">{title}</h2>
    </section>
  );
}
