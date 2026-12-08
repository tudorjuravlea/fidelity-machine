// lint-negative: raw-hex-arbitrary-rgb. The planted fault is the ring colour on the amount.
export function Balance({ amount }: { amount: string }) {
  return (
    <section className="balance">
      <h2 className="balance-title">Your accounts</h2>
      <p className="amount ring-[rgb(1_2_3)]">{amount}</p>
    </section>
  );
}
