export default function Loading() {
  return (
    <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 sm:py-10" aria-busy="true" aria-label="Loading the admin console">
      <div className="h-8 w-40 animate-pulse rounded bg-muted" />
      <div className="mt-5 flex gap-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-9 w-24 animate-pulse rounded-md bg-muted" />)}</div>
      <div className="mt-6 space-y-4">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-56 animate-pulse rounded-lg border bg-muted/40" />)}</div>
    </main>
  );
}
