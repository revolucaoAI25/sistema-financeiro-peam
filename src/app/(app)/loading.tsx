export default function Carregando() {
  return (
    <div role="status" aria-label="Carregando" className="animate-pulse space-y-4">
      <div className="h-8 w-56 rounded bg-linha" />
      <div className="grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-cartao bg-linha/70" />)}</div>
      <div className="h-80 rounded-cartao bg-linha/50" />
    </div>
  );
}
