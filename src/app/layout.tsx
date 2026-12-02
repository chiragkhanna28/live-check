import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LiveCheck",
  description: "Shows which items on a SitecoreAI page are published to Experience Edge, and why others are not.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* Browser extensions (e.g. Grammarly) add attributes to <body>; ignore those differences only. */}
      <body className="bg-body-bg text-body-text antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
