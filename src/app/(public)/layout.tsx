import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import { APP } from "@/lib/app-info";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/support", label: "Support" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];
const LINK = "rounded px-1 py-1 text-subtle-text hover:text-primary-fg focus-visible:outline-2 focus-visible:outline-primary";

/** Frame of the public pages: website, support, privacy and terms. */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lc-canvas flex min-h-screen flex-col">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:m-2 focus:rounded focus:bg-body-bg focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-border-color bg-body-bg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold">
            <Logo className="size-8" />
            {APP.name}
          </Link>
          <nav aria-label="Main" className="ml-auto flex flex-wrap items-center gap-x-4 text-base">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={LINK}>
                {l.label}
              </Link>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <main id="content" className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        {children}
      </main>
      <footer className="border-t border-border-color bg-body-bg">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm text-subtle-text">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-4">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={LINK}>
                {l.label}
              </Link>
            ))}
          </nav>
          <Separator />
          <p>
            {APP.name} is provided by{" "}
            <a href={APP.publisherUrl} className="text-primary-fg underline">
              {APP.publisher}
            </a>
            , not by Sitecore. Sitecore, SitecoreAI and Experience Edge are trademarks of their owners.
          </p>
        </div>
      </footer>
    </div>
  );
}
