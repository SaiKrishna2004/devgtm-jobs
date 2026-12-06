export default function Loading() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 sm:px-6" aria-busy="true" aria-label="Loading jobs">
      <div className="pb-6 pt-14">
        <div className="h-9 w-2/3 max-w-xl animate-pulse rounded bg-muted" />
        <div className="mt-4 h-4 w-48 animate-pulse rounded bg-muted" />
      </div>
      <div className="h-11 animate-pulse rounded-lg bg-muted" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[230px_1fr]">
        <div className="hidden space-y-2 lg:block">{Array.from({ length: 10 }).map((_, i) => <div key={i} className="h-7 animate-pulse rounded bg-muted" />)}</div>
        <ul>{Array.from({ length: 8 }).map((_, i) => (
          <li key={i} className="flex h-[68px] items-center gap-4 px-3">
            <div className="size-8 animate-pulse rounded-md bg-muted" />
            <div className="flex-1 space-y-2"><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-3 w-1/3 animate-pulse rounded bg-muted" /></div>
          </li>
        ))}</ul>
      </div>
    </main>
  );
}
