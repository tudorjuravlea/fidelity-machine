// lint-negative: raw-hex-tsx. One planted fault: the hand-typed border colour on the status pill.
// Everything else that holds a hash sign and hex digits here is copy on a tag, an id or a link.
export function Ticket({ open }: { open: boolean }) {
  return (
    <article id="abc123" data-testid="row-#abc999" className="ticket">
      <a href="#abc123" aria-label="Issue #feed12" title="see #bad123">
        Ticket #1234
      </a>
      <p className="note">see #cafe42 for details</p>
      <span className="pill border-[#0e5a36]" title={"Build #abcdef"}>Order #123456</span>
    </article>
  );
}
