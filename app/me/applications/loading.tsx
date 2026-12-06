export default function Loading() {
  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10" aria-busy="true" aria-label="Loading your applications">
      <div className="h-8 w-52 animate-pulse rounded bg-muted" />
      <div className="mt-5 h-12 animate-pulse rounded-lg bg-muted" />
      <ul className="mt-6 divide-y divide-border/60 rounded-lg border">
        {Array.from({ length: 4 }).map((_, i) => (
          <li key={i} className="space-y-2 px-4 py-4"><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-3 w-2/3 animate-pulse rounded bg-muted" /></li>
        ))}
      </ul>
    </main>
  );
}
