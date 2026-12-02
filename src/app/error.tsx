"use client";

import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

/** Shown when something fails while drawing the page. Nothing about the error is sent anywhere. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="lc-canvas flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo className="size-14" />
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-base text-subtle-text">Your content was not changed. Try again, or reload the app.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
