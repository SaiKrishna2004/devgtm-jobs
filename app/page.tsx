export default function Home() {
  return (
    <main className="mx-auto flex min-h-svh max-w-[1100px] flex-col justify-center px-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Coming soon
      </p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
        DevGTM Jobs
      </h1>
      <p className="mt-4 max-w-xl text-lg text-muted-foreground">
        GTM jobs at dev-tool and infra companies. Verified live, daily.
      </p>
      <a
        href="https://www.reo.dev/?utm_source=devgtm_jobs&utm_medium=banner&utm_campaign=header"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-8 inline-flex w-fit items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        by Reo.Dev
      </a>
    </main>
  );
}
