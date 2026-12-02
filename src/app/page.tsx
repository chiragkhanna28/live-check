import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Landing page for the deployment URL. Extension routes only work inside SitecoreAI. */
export default function Home() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <Card style="outline">
        <CardHeader>
          <CardTitle>LiveCheck</CardTitle>
          <CardDescription>A Sitecore Marketplace app for SitecoreAI.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-subtle-text">
          This app runs inside SitecoreAI. Install it from the Sitecore Marketplace, then open it from Page Builder or
          the Apps menu.
        </CardContent>
      </Card>
    </main>
  );
}
