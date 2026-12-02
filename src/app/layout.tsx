import type { Metadata } from "next";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LiveCheck for SitecoreAI", template: "%s | LiveCheck" },
  description: "Shows which items on a SitecoreAI page are published to Experience Edge, and why others are not.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The theme script and browser extensions (e.g. Grammarly) change attributes; ignore those differences only.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="bg-body-bg text-body-text antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
