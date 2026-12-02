import { mdiEmailOutline, mdiShieldAlertOutline, mdiStethoscope } from "@mdi/js";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MailLink } from "@/components/prose";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { APP } from "@/lib/app-info";
import { Icon } from "@/lib/icon";

export const metadata: Metadata = {
  title: "Support",
  description: "Help with LiveCheck: installation, what each status means, limits, and how to contact us.",
};

const QUESTIONS: { title: string; items: { q: string; a: ReactNode }[] }[] = [
  {
    title: "Getting started",
    items: [
      {
        q: "How do I install LiveCheck?",
        a: (
          <p>
            An organization admin installs it from the Sitecore Marketplace and selects the SitecoreAI environments it may use. It then
            appears in the Apps menu of SitecoreAI (whole site) and as a panel in Page Builder (the open page).
          </p>
        ),
      },
      {
        q: "Which permissions does it need, and why?",
        a: (
          <ul className="list-disc pl-5">
            <li>SitecoreAI API access: to read layouts, items and publishing settings.</li>
            <li>Download files: for Export CSV.</li>
            <li>Copy to clipboard: for copying reports and item paths.</li>
          </ul>
        ),
      },
      {
        q: "Can it change or publish my content?",
        a: <p>No. It only reads. You publish in SitecoreAI as usual, then select Check again.</p>,
      },
    ],
  },
  {
    title: "Understanding results",
    items: [
      {
        q: "What do the statuses mean?",
        a: (
          <dl className="grid gap-2">
            {[
              ["Up to date", "Live content matches the latest content."],
              ["Needs publishing", "It is live, but visitors still see an older version."],
              ["Not live yet", "It can be published, but is not on the live site."],
              ["Waiting", "Workflow, a schedule or publishing settings hold it back."],
              ["Should not be live", "Publishing is off or over, but it is still live."],
              ["Not in this language", "There is no version to publish in this language."],
              ["Couldn't check", "Something could not be read, so no status is claimed."],
            ].map(([term, text]) => (
              <div key={term}>
                <dt className="inline font-semibold">{term}: </dt>
                <dd className="inline">{text}</dd>
              </div>
            ))}
          </dl>
        ),
      },
      {
        q: "I published, but it still shows as not live.",
        a: (
          <p>
            Wait until the publish has finished, then select Check again. If it stays, check that every item under the next step was
            published in that language. Images are separate items in the Media Library.
          </p>
        ),
      },
      {
        q: "LiveCheck says Published, but my website looks old.",
        a: (
          <p>
            LiveCheck checks Experience Edge, which delivers content to your website. The website can keep pages in its own cache for a
            while, and can show code that is not deployed yet.
          </p>
        ),
      },
      {
        q: "What is not checked?",
        a: (
          <ul className="list-disc pl-5">
            <li>Personalized versions and dictionary entries.</li>
            <li>Images inside rich text, and image files replaced under the same item.</li>
            <li>Website caches, deployed code, and content that a website fetches from elsewhere.</li>
            <li>Items that a GraphQL query returns without their ID. A note says so.</li>
          </ul>
        ),
      },
    ],
  },
  {
    title: "Problems",
    items: [
      {
        q: "“Can't connect to SitecoreAI”",
        a: <p>LiveCheck only runs inside SitecoreAI. Open it from the Apps menu or Page Builder, not by its web address.</p>,
      },
      {
        q: "“The app has no access to this SitecoreAI environment”",
        a: (
          <p>
            An organization admin opens My apps, selects More actions, then Update installation options, and selects this environment.
          </p>
        ),
      },
      {
        q: "Copy or Export does not work.",
        a: (
          <p>
            Ask an admin to check that the app&apos;s permissions are accepted for this installation. If copying is blocked, the text is
            shown so that you can select it.
          </p>
        ),
      },
    ],
  },
];

const CARDS: { icon: string; title: string; body: ReactNode }[] = [
  {
    icon: mdiEmailOutline,
    title: "Contact us",
    body: (
      <>
        Write to <MailLink />. Say which page, what you expected and what you saw. Please do not send passwords or keys.
      </>
    ),
  },
  {
    icon: mdiStethoscope,
    title: "Check the connection",
    body: "In LiveCheck, open Troubleshooting and run the connection check. Its result holds no content, IDs or URLs, so you can send it to us.",
  },
  {
    icon: mdiShieldAlertOutline,
    title: "Report a security issue",
    body: (
      <>
        Write to <MailLink /> with “Security” in the subject. Please give us time to fix it before you tell others.
      </>
    ),
  },
];

export default function SupportPage() {
  return (
    <div className="flex flex-col gap-8">
      <header className="max-w-3xl">
        <h1 className="text-4xl font-semibold tracking-tight">Support</h1>
        <p className="mt-4 text-lg leading-relaxed">Answers to common questions, and how to reach {APP.publisher}.</p>
      </header>
      <div className="grid gap-4 md:grid-cols-3">
        {CARDS.map((c) => (
          <Card key={c.title} style="outline" padding="md" className="gap-3 rounded-xl hover:shadow-none">
            <CardHeader>
              <span className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary-bg text-primary-fg">
                <Icon path={c.icon} className="size-5" aria-hidden />
              </span>
              <CardTitle>
                <h2 className="text-lg">{c.title}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-base leading-relaxed text-subtle-text">{c.body}</CardContent>
          </Card>
        ))}
      </div>
      {QUESTIONS.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-3 text-xl font-semibold">{group.title}</h2>
          <Card style="outline" padding="sm" className="rounded-xl hover:shadow-none">
            <Accordion type="multiple">
              {group.items.map((item) => (
                <AccordionItem key={item.q} value={item.q}>
                  <AccordionTrigger className="font-semibold">{item.q}</AccordionTrigger>
                  <AccordionContent className="text-base leading-relaxed">{item.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Card>
        </section>
      ))}
      <p className="text-sm text-subtle-text">
        {APP.name} version {APP.version}
      </p>
    </div>
  );
}
