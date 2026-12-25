/** Un número con su nombre. */
export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-sm leading-tight text-muted">{label}</dt>
      <dd className="tabular font-display text-3xl leading-tight font-bold">{value}</dd>
    </div>
  );
}
