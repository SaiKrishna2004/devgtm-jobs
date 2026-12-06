export default function Loading() {
  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10" aria-busy="true" aria-label="Loading applicants">
      <div className="h-4 w-24 animate-pulse rounded bg-muted" />
      <div className="mt-4 h-8 w-40 animate-pulse rounded bg-muted" />
      <ul className="mt-6 divide-y divide-border/60 rounded-lg border">
        {Array.from({ length: 3 }).map((_, i) => (
          <li key={i} className="space-y-2 px-4 py-4"><div className="h-4 w-1/3 animate-pulse rounded bg-muted" /><div className="h-3 w-1/2 animate-pulse rounded bg-muted" /></li>
        ))}
      </ul>
    </main>
  );
}
