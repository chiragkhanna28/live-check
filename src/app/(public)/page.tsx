import {
  mdiArrowRight,
  mdiEyeCheckOutline,
  mdiFileTreeOutline,
  mdiImageOutline,
  mdiLayersTripleOutline,
  mdiLockOutline,
  mdiTranslate,
} from "@mdi/js";
import Link from "next/link";
import { STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP } from "@/lib/app-info";
import { Icon } from "@/lib/icon";
import { cn } from "@/lib/utils";
import type { Status } from "@/lib/verdict";

const FEATURES = [
  {
    icon: mdiLayersTripleOutline,
    title: "The whole page, not just the page item",
    text: "Datasources, items picked in fields, shared global content and images in image fields are checked too.",
  },
  {
    icon: mdiEyeCheckOutline,
    title: "What visitors see now",
    text: "Compare the live text with your latest version, side by side, with the changed words marked.",
  },
  {
    icon: mdiArrowRight,
    title: "A clear next step",
    text: "Each problem names the item to publish and where to find it, or says what holds it back.",
  },
  {
    icon: mdiFileTreeOutline,
    title: "One page or a whole site",
    text: "Check the open page in Page Builder, or scan a section of the site and export the results.",
  },
  { icon: mdiTranslate, title: "Every language", text: "See what is live in each language of your site." },
  {
    icon: mdiLockOutline,
    title: "Reads only",
    text: "Nothing is changed or published. Your content stays in your browser and is never sent to us.",
  },
];

const STEPS = [
  { title: "Open", text: "Start LiveCheck from the Apps menu, or open its panel in Page Builder." },
  { title: "Check", text: "Select a page, or scan many at once." },
  { title: "Publish", text: "Follow the next steps in SitecoreAI, then check again." },
];

const EXAMPLE: { name: string; where: string; status: Status; icon?: string }[] = [
  { name: "Summer sale", where: "Page", status: "live" },
  { name: "Hero banner", where: "Hero", status: "waiting" },
  { name: "Promo card", where: "Promo", status: "not-published" },
  { name: "promo-photo", where: "Promo, Image field", status: "not-published", icon: mdiImageOutline },
];

/** The app's website. */
export default function Home() {
  return (
    <div className="flex flex-col gap-16">
      <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Badge colorScheme="primary" size="lg" className="rounded-full px-3">
            A Sitecore Marketplace app for SitecoreAI
          </Badge>
          <h1 className="mt-5 text-5xl leading-tight font-semibold tracking-tight">Is your content really live?</h1>
          <p className="mt-4 max-w-xl text-xl leading-relaxed text-subtle-text">
            {APP.name} shows which parts of a page are on the live site, what still needs publishing, and what to do next.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <a href="#how">See how it works</a>
            </Button>
            <Button asChild size="lg" variant="outline" colorScheme="neutral">
              <Link href="/support">Get support</Link>
            </Button>
          </div>
        </div>
        <Card style="outline" padding="lg" className="rounded-2xl shadow-xl hover:shadow-xl">
          <CardHeader>
            <CardTitle className="text-lg">Summer sale</CardTitle>
            <CardDescription>Example result: 2 things to publish</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2.5">
              {EXAMPLE.map((e) => (
                <li key={e.name} className="flex flex-wrap items-center gap-3 rounded-xl border border-border-color p-3">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      STATUS_STYLE[e.status].tint,
                      STATUS_STYLE[e.status].text,
                    )}
                  >
                    <Icon path={e.icon ?? STATUS_STYLE[e.status].icon} className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{e.name}</span>
                    <span className="block truncate text-sm text-subtle-text">{e.where}</span>
                  </span>
                  <StatusBadge status={e.status} />
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-xl bg-primary-bg p-3 text-base text-primary-fg">
              <span className="font-semibold">Next step:</span> Publish these 2 items in en.
            </p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="features">
        <h2 id="features" className="mb-6 text-3xl font-semibold tracking-tight">
          Know before you tell anyone it is live
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} style="outline" padding="md" className="gap-2 rounded-xl">
              <span className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary-bg text-primary-fg">
                <Icon path={f.icon} className="size-6" aria-hidden />
              </span>
              <h3 className="text-lg font-semibold">{f.title}</h3>
              <p className="text-base leading-relaxed text-subtle-text">{f.text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="scroll-mt-6">
        <h2 id="how-title" className="mb-6 text-3xl font-semibold tracking-tight">
          How it works
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-border-color bg-body-bg p-5">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-base font-semibold text-inverse-text" aria-hidden>
                {i + 1}
              </span>
              <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
              <p className="text-base leading-relaxed text-subtle-text">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-2xl border border-border-color bg-body-bg p-8">
        <h2 className="text-2xl font-semibold">Private by design</h2>
        <p className="mt-2 max-w-3xl text-lg leading-relaxed text-subtle-text">
          No accounts, cookies, analytics or AI. The app has no database, and no server that receives your content. Read the{" "}
          <Link href="/privacy" className="text-primary-fg underline">
            privacy policy
          </Link>{" "}
          and the{" "}
          <Link href="/terms" className="text-primary-fg underline">
            terms
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
