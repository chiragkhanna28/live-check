import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { APP } from "@/lib/app-info";

export function MailLink() {
  return (
    <a href={`mailto:${APP.contactEmail}`} className="break-words text-primary-fg underline">
      {APP.contactEmail}
    </a>
  );
}

export interface Section {
  id: string;
  title: string;
  body: ReactNode;
}

/** A long text page, with its contents listed at the side. */
export function Document({ title, intro, sections }: { title: string; intro: ReactNode; sections: Section[] }) {
  return (
    <div className="flex flex-col gap-8">
      <header className="max-w-3xl">
        <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-subtle-text">Last updated: {APP.updated}</p>
        <p className="mt-4 text-lg leading-relaxed">{intro}</p>
      </header>
      <div className="grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="On this page" className="self-start text-base lg:sticky lg:top-6">
          <p className="mb-2 font-semibold">On this page</p>
          <ul className="flex flex-col gap-1.5">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-subtle-text hover:text-primary-fg hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Card style="outline" className="min-w-0 rounded-xl hover:shadow-none">
          <CardContent className="flex flex-col gap-8">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-6" aria-labelledby={`${s.id}-title`}>
                <h2 id={`${s.id}-title`} className="mb-2 text-xl font-semibold">
                  {s.title}
                </h2>
                <div className="flex flex-col gap-3 text-base leading-relaxed [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">{s.body}</div>
              </section>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
