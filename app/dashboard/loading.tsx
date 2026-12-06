export default function Loading() {
  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 sm:py-10" aria-busy="true" aria-label="Loading your roles">
      <div className="flex items-center justify-between"><div className="h-8 w-40 animate-pulse rounded bg-muted" /><div className="h-11 w-28 animate-pulse rounded-lg bg-muted md:h-9" /></div>
      <div className="mt-6 h-4 w-20 animate-pulse rounded bg-muted" />
      <ul className="mt-2 divide-y divide-border/60 rounded-lg border">
        {Array.from({ length: 4 }).map((_, i) => (
          <li key={i} className="flex items-center gap-3 px-4 py-3">
            <div className="flex-1 space-y-2"><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-3 w-2/3 animate-pulse rounded bg-muted" /></div>
            <div className="size-9 animate-pulse rounded-md bg-muted" />
          </li>
        ))}
      </ul>
    </main>
  );
}
