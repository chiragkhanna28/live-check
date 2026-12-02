import type { Metadata } from "next";
import { Document, MailLink, type Section } from "@/components/prose";
import { APP } from "@/lib/app-info";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What LiveCheck reads, what it does not collect or store, and how to contact us about your data.",
};

const DATA = [
  {
    what: "Content of your SitecoreAI site: page layouts, item names, IDs, paths, field values, workflow and publishing settings",
    why: "To compare the latest version with the published version",
    where: "Memory of your browser only. Not sent to us",
    kept: "Until you close or reload the app",
  },
  {
    what: "SitecoreAI context: environment context IDs, site, page and language",
    why: "To read from the right environment",
    where: "Memory of your browser only. Not sent to us",
    kept: "Until you close or reload the app",
  },
  {
    what: "Theme choice (light or dark)",
    why: "To show the app the way you chose",
    where: "Local storage of your browser",
    kept: "Until you clear your browser storage",
  },
  {
    what: "Technical request data, such as IP address, browser type, time and requested file",
    why: "To deliver the app's files and keep the service secure",
    where: "Our hosting provider. Holds no site content",
    kept: "For as long as the hosting provider keeps its request logs",
  },
  {
    what: "Support emails: your address and what you write",
    why: "To answer you",
    where: `${APP.publisher}'s email system`,
    kept: "As long as needed to handle your request, unless the law requires longer",
  },
];

const sections: Section[] = [
  {
    id: "summary",
    title: "Summary",
    body: (
      <ul>
        <li>LiveCheck reads your content to check it. It never changes or publishes anything.</li>
        <li>Your content stays in your browser. We have no database, and no server that receives it.</li>
        <li>The app sets no cookies and has no accounts, advertising, analytics or tracking.</li>
        <li>The app uses no artificial intelligence or machine learning.</li>
        <li>We do not sell personal data.</li>
      </ul>
    ),
  },
  {
    id: "who",
    title: "Who we are",
    body: (
      <p>
        {APP.name} is provided by {APP.publisher}. {APP.publisher} decides how the data that reaches us is used: technical request data
        and support emails. Questions and requests: <MailLink />.
      </p>
    ),
  },
  {
    id: "data",
    title: "What is processed, and why",
    body: (
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Data that is processed">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-border-color">
              {["Data", "Purpose", "Where", "Kept"].map((h) => (
                <th key={h} scope="col" className="py-2 pr-4 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DATA.map((d) => (
              <tr key={d.what} className="border-b border-border-color align-top last:border-0">
                <td className="py-3 pr-4">{d.what}</td>
                <td className="py-3 pr-4">{d.why}</td>
                <td className="py-3 pr-4">{d.where}</td>
                <td className="py-3">{d.kept}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "how",
    title: "How the app reads your content",
    body: (
      <p>
        {APP.name} runs inside SitecoreAI, in your browser. It asks SitecoreAI for content through the Sitecore Marketplace SDK, with the
        access that your organization granted when it installed the app. It has no credentials of its own. Sitecore processes those
        requests under its own agreement with your organization.
      </p>
    ),
  },
  {
    id: "exports",
    title: "Files and text you take out",
    body: (
      <p>
        When you export a CSV file, or copy a report or a path, it is created in your browser and goes to your device. After that it is
        under your control.
      </p>
    ),
  },
  {
    id: "legal",
    title: "Legal basis",
    body: (
      <p>
        Where the GDPR applies, we process technical request data for our legitimate interest in delivering a secure service, and
        support emails for our legitimate interest in answering you, or to take steps that you ask for.
      </p>
    ),
  },
  {
    id: "sharing",
    title: "Who receives data",
    body: (
      <p>
        Our hosting provider handles technical request data, and our email provider handles support emails, on our behalf. They may
        process data in countries other than yours, with the safeguards the law requires. We disclose data to others only when the law
        requires it. Ask us for the current list of providers and locations.
      </p>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        The app is delivered over HTTPS with HSTS. Its content security policy allows connections only to the app itself, and only
        Sitecore may embed it. Report a security concern to <MailLink />.
      </p>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>
          Depending on where you live, for example under the GDPR or the CCPA, you can ask to see, correct, delete, restrict or export
          your personal data, object to its use, and complain to your data protection authority. We do not treat you differently for
          using your rights.
        </p>
        <p>
          Write to <MailLink />. We answer within the time the law sets, and may need to confirm who you are first. For content stored in
          SitecoreAI, please contact the organization that owns the site.
        </p>
      </>
    ),
  },
  {
    id: "deletion",
    title: "Deleting data",
    body: (
      <p>
        Closing the app removes the content it read from your browser&apos;s memory. Clearing the browser storage removes the theme
        choice. Removing the app in SitecoreAI ends its access. To have support emails deleted, write to <MailLink />.
      </p>
    ),
  },
  { id: "children", title: "Children", body: <p>The app is for business use and is not directed at children.</p> },
  {
    id: "changes",
    title: "Changes to this policy",
    body: <p>We update this page when the app or the law changes, and change the date at the top.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <Document
      title="Privacy policy"
      intro="LiveCheck checks your content without collecting it. This page says what is read, where it stays, and what your rights are."
      sections={sections}
    />
  );
}
