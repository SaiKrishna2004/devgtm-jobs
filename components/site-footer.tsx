import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>DevGTM Jobs · GTM jobs at dev-tool and infra companies. Verified live, twice a day. Built by Sai Krishna Madiraju for Reo.Dev.</p>
        <nav aria-label="Footer" className="-mx-3 flex gap-2 sm:mx-0">
          {[["/about", "About"], ["/privacy", "Privacy"], ["/terms", "Terms"]].map(([href, label]) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-md px-3 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
