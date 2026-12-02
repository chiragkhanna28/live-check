import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="lc-canvas flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo className="size-14" />
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-base text-subtle-text">The page you are looking for does not exist.</p>
      <Button asChild>
        <Link href="/">Go to LiveCheck</Link>
      </Button>
    </main>
  );
}
