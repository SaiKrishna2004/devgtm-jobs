import Link from "next/link";

export default function Page() {
  return (
    <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center gap-3 p-6">
      <h1 className="text-xl font-semibold tracking-tight">That link didn&apos;t work</h1>
      <p className="text-sm text-muted-foreground">
        Sign-in links expire after 15 minutes and work once. Request a new one and try again.
      </p>
      <Link href="/" className="text-sm underline underline-offset-4">
        Back to jobs
      </Link>
    </main>
  );
}
