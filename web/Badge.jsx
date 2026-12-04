/** A short label. `tone` is pass, fail, unclear or review. */
export function Badge({ tone, children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
