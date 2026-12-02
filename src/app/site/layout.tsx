import type { Metadata } from "next";

/** Only works inside SitecoreAI, so it is kept out of search engines. */
export const metadata: Metadata = { title: "Site check", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
