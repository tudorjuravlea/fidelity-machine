// lint-negative: raw-hex-between-string-tags. The planted fault is the accent colour, on a line
// between two tags that are written in strings: what stands between them is code, not text.
export function row(label: string): string {
  let html = "<li>";
  const accent = "#0e5a36";
  html += label + "</li>";
  return html.replace("li", `li data-accent=${accent.length}`);
}
