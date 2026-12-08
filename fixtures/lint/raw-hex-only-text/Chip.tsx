// lint-negative: raw-hex-only-text. The planted fault is the chip's text, which is nothing but a
// colour: a value handed to the component, not copy. The label beside it is copy and stays quiet.
export function Legend() {
  return (
    <li className="legend">
      <Chip>#0e5a36</Chip>
      <span className="legend-label">Ticket #1234</span>
    </li>
  );
}
