import type { Metadata } from "next";
import Link from "next/link";
import { Document, MailLink, type Section } from "@/components/prose";
import { APP } from "@/lib/app-info";

export const metadata: Metadata = { title: "Terms and conditions", description: "The terms for using LiveCheck for SitecoreAI." };

const LINK = "text-primary-fg underline";

const sections: Section[] = [
  {
    id: "agreement",
    title: "These terms",
    body: (
      <p>
        These terms are between {APP.publisher} and the organization that installs or uses {APP.name}. By installing or using the app you
        accept them for your organization and confirm that you may do so. If you do not agree, do not use the app.
      </p>
    ),
  },
  {
    id: "service",
    title: "What the app does",
    body: (
      <p>
        {APP.name} compares the latest content of a SitecoreAI page with the content on Experience Edge, and shows what still needs
        publishing. It only reads: it does not create, change, publish or delete content.
      </p>
    ),
  },
  {
    id: "licence",
    title: "Your right to use it",
    body: (
      <p>
        While these terms apply, your organization may use the app for its own business, through SitecoreAI. The right is not exclusive
        and cannot be transferred. {APP.publisher} and its licensors keep all other rights. Open source parts are under their own
        licences.
      </p>
    ),
  },
  {
    id: "price",
    title: "Price",
    body: (
      <p>The app is free of charge. Your Sitecore subscription is separate, and any Sitecore usage limits apply to what the app reads.</p>
    ),
  },
  {
    id: "use",
    title: "Acceptable use",
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>use the app unlawfully, or with content or environments you have no right to access;</li>
          <li>try to get around its security, overload it or disrupt it;</li>
          <li>resell the app or present it as your own;</li>
          <li>remove notices about ownership or licences.</li>
        </ul>
      </>
    ),
  },
  {
    id: "content",
    title: "Your content",
    body: (
      <p>
        Your content stays yours. The app reads it in the user&apos;s browser and does not send it to {APP.publisher}. See the{" "}
        <Link href="/privacy" className={LINK}>
          privacy policy
        </Link>
        .
      </p>
    ),
  },
  {
    id: "results",
    title: "Results are a help, not a guarantee",
    body: (
      <>
        <p>
          Results describe what SitecoreAI and Experience Edge returned when the check ran. They do not cover everything a visitor can
          see. For example, personalized versions, dictionary entries, replaced image files, website caches, and content that a website
          fetches from elsewhere are not checked.
        </p>
        <p>Look at important pages on the live site before you rely on a result.</p>
      </>
    ),
  },
  {
    id: "third",
    title: "Sitecore",
    body: (
      <p>
        The app depends on Sitecore products that {APP.publisher} does not control. They can change or be unavailable. The app is provided
        by {APP.publisher}, and Sitecore is not a party to these terms.
      </p>
    ),
  },
  {
    id: "support",
    title: "Support and changes",
    body: (
      <p>
        See{" "}
        <Link href="/support" className={LINK}>
          support
        </Link>
        . We may change, suspend or end the app. No response time or availability is promised unless agreed in writing.
      </p>
    ),
  },
  {
    id: "warranty",
    title: "No warranty",
    body: (
      <p>
        To the extent the law allows, the app is provided “as is” and “as available”, without warranties of any kind, express or implied,
        including fitness for a purpose, accuracy and non-infringement.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Liability",
    body: (
      <p>
        To the extent the law allows, {APP.publisher} is not liable for indirect or consequential loss, or for lost profit, revenue, data
        or goodwill, arising from the app. Nothing in these terms limits liability that the law does not allow to be limited.
      </p>
    ),
  },
  {
    id: "end",
    title: "Ending",
    body: (
      <p>
        You can stop at any time by removing the app in SitecoreAI. We may end your right to use it if you break these terms. Sections
        that by their nature should continue, such as ownership and liability, do.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: <p>We may update these terms and change the date at the top. If you keep using the app after a change, the new terms apply.</p>,
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        {APP.publisher}: <MailLink />
      </p>
    ),
  },
];

export default function TermsPage() {
  return <Document title="Terms and conditions" intro="The terms for using LiveCheck for SitecoreAI." sections={sections} />;
}
