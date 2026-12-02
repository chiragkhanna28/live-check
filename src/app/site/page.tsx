"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AccessNotice } from "@/components/access-notice";
import { PageTree } from "@/components/page-tree";
import { AppShell } from "@/components/providers/app-shell";
import { useContextIds, useMarketplaceClient } from "@/components/providers/marketplace";
import { SiteResults } from "@/components/site-results";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { type Api, createApi } from "@/lib/api";
import { type PageResult, checkPage } from "@/lib/check-page";
import { type Probe, runDiagnostics } from "@/lib/diagnostics";
import type { CheckFailure } from "@/lib/report";
import { type PageNode, type SiteOption, listChildren, listPages, listSites } from "@/lib/site";

const PAGE_LIMIT = 500;

interface Progressing {
  phase: "listing" | "checking" | "done" | "stopped";
  done: number;
  total: number;
  truncated: boolean;
}

function SiteCheck({ api, contextId, sites }: { api: Api; contextId: string; sites: SiteOption[] }) {
  const client = useMarketplaceClient();
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const site = sites.find((s) => s.id === siteId);
  const [languages, setLanguages] = useState<string[]>(sites[0]?.languages.slice(0, 1) ?? []);
  const treeLanguage = languages[0] ?? site?.languages[0] ?? "en";
  const [tree, setTree] = useState<{ key: string; children?: PageNode[]; error?: string }>();
  const [start, setStart] = useState<PageNode>();
  const [includeChildren, setIncludeChildren] = useState(true);
  const [progress, setProgress] = useState<Progressing>();
  const [results, setResults] = useState<PageResult[]>([]);
  const [failures, setFailures] = useState<CheckFailure[]>([]);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | undefined>(undefined);

  const homeId = site?.homePageId;
  const root: PageNode | undefined = homeId
    ? { id: homeId, name: "Home", hasChildren: true, hasPresentation: true }
    : undefined;
  const treeKey = `${siteId}|${treeLanguage}`;

  useEffect(() => {
    if (!homeId) return;
    let cancelled = false;
    listChildren(client, contextId, siteId, homeId, treeLanguage)
      .then((children) => !cancelled && setTree({ key: treeKey, children }))
      .catch((e: Error) => !cancelled && setTree({ key: treeKey, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [client, contextId, homeId, siteId, treeKey, treeLanguage]);

  // Leaving the page stops a running check.
  useEffect(() => () => abort.current?.abort(), []);

  const running = progress?.phase === "listing" || progress?.phase === "checking";
  const from = start ?? root;

  async function run() {
    if (!site || !homeId || !from || languages.length === 0) return;
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    setResults([]);
    setFailures([]);
    setError(undefined);
    setRunId((n) => n + 1);
    setProgress({ phase: "listing", done: 0, total: 0, truncated: false });
    try {
      // A page can exist in one language only, so pages are listed per language.
      const jobs: { page: PageNode; language: string }[] = [];
      let truncated = false;
      for (const language of languages) {
        const list = await listPages(client, contextId, site.id, from, includeChildren, language, PAGE_LIMIT, signal);
        truncated ||= list.truncated;
        jobs.push(...list.pages.map((page) => ({ page, language })));
      }
      let done = 0;
      setProgress({ phase: "checking", done, total: jobs.length, truncated });
      for (const { page, language } of jobs) {
        if (signal.aborted) break;
        try {
          const ref = { id: page.id, name: page.displayName || page.name, siteName: site.name, homeId };
          const result = await checkPage(api, ref, language);
          if (signal.aborted) break;
          setResults((prev) => [...prev, result]);
        } catch (e) {
          setFailures((prev) => [...prev, { page: page.path ?? page.name, language, error: (e as Error).message }]);
        }
        done++;
        setProgress({ phase: "checking", done, total: jobs.length, truncated });
      }
      setProgress({ phase: signal.aborted ? "stopped" : "done", done, total: jobs.length, truncated });
    } catch (e) {
      setError((e as Error).message);
      setProgress(undefined);
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4 self-start rounded-xl border border-border-color bg-body-bg p-5 shadow-xs md:sticky md:top-6">
        <h2 className="text-md font-semibold">What to check</h2>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-subtle-text">Site</Label>
          <Select
            value={siteId}
            disabled={running}
            onValueChange={(value) => {
              setSiteId(value);
              setLanguages(sites.find((s) => s.id === value)?.languages.slice(0, 1) ?? []);
              setStart(undefined);
              setResults([]);
              setFailures([]);
              setProgress(undefined);
            }}
          >
            <SelectTrigger size="sm" className="w-full" aria-label="Site">
              <SelectValue placeholder="Select a site" />
            </SelectTrigger>
            <SelectContent>
              {sites.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <fieldset className="flex flex-col gap-1 text-sm" disabled={running}>
          <legend className="mb-1 text-xs text-subtle-text">Languages</legend>
          {site?.languages.map((code) => (
            <label key={code} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={languages.includes(code)}
                onChange={(e) =>
                  setLanguages((prev) =>
                    e.target.checked
                      ? (site?.languages ?? []).filter((l) => l === code || prev.includes(l))
                      : prev.filter((l) => l !== code),
                  )
                }
              />
              {site.languageNames[code] ?? code} ({code})
            </label>
          ))}
        </fieldset>

        <p className="-mb-3 text-xs text-subtle-text">Start page</p>
        {!root ? (
          <Alert variant="warning">
            <AlertDescription>SitecoreAI returned no home page for this site, so it can&apos;t be checked.</AlertDescription>
          </Alert>
        ) : tree?.key !== treeKey ? (
          <Skeleton className="h-32 w-full" />
        ) : tree.error ? (
          <Alert variant="danger">
            <AlertDescription>{tree.error}</AlertDescription>
          </Alert>
        ) : (
          <PageTree
            key={treeKey}
            client={client}
            contextId={contextId}
            siteId={siteId}
            language={treeLanguage}
            root={root}
            rootChildren={tree.children}
            selectedId={from?.id}
            disabled={running}
            onSelect={setStart}
          />
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeChildren} disabled={running} onChange={(e) => setIncludeChildren(e.target.checked)} />
          Include pages below
        </label>
        {running ? (
          <Button variant="outline" onClick={() => abort.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button onClick={() => void run()} disabled={!root || languages.length === 0}>
            Check now
          </Button>
        )}
      </aside>

      <section className="flex min-w-0 flex-col gap-4">
        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!progress && !error && (
          <p className="rounded-xl border border-dashed border-border-color bg-body-bg p-10 text-center text-sm text-subtle-text">
            Choose what to check, then select <span className="font-semibold">Check now</span>. LiveCheck compares each
            page, and everything on it, with what visitors see.
          </p>
        )}
        {progress && (
          <div className="flex flex-col gap-2" role="status">
            <p className="text-sm">
              {progress.phase === "listing"
                ? "Listing pages…"
                : progress.phase === "done"
                  ? `Finished: ${progress.done} of ${progress.total} checked`
                  : progress.phase === "stopped"
                    ? `Stopped: ${progress.done} of ${progress.total} checked`
                    : `Checking ${progress.done + 1} of ${progress.total}…`}
            </p>
            {progress.phase === "checking" && <Progress value={progress.total ? Math.round((100 * progress.done) / progress.total) : 0} />}
            {progress.truncated && (
              <p className="text-xs text-warning-fg">Only the first {PAGE_LIMIT} pages per language are checked. Choose a section to check the rest.</p>
            )}
          </div>
        )}

        {results.length + failures.length > 0 && (
          <SiteResults
            key={runId}
            results={results}
            failures={failures}
            siteName={site?.name ?? "site"}
            running={running}
            showLanguage={(site?.languages.length ?? 0) > 1}
          />
        )}
      </section>
    </div>
  );
}

function ConnectionCheck({ api, ids, sites }: { api: Api; ids: { live: string; preview: string }; sites: SiteOption[] }) {
  const client = useMarketplaceClient();
  const [probes, setProbes] = useState<Probe[]>([]);
  const [busy, setBusy] = useState(false);
  const site = sites.find((s) => s.homePageId);

  async function run() {
    setBusy(true);
    setProbes([]);
    const target = site?.homePageId
      ? { homeId: site.homePageId, siteName: site.name, language: site.languages[0] ?? "en" }
      : undefined;
    await runDiagnostics(client, ids, api, target, (p) =>
      setProbes((prev) => [...prev, p]),
    );
    setBusy(false);
  }

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <p className="text-sm">
        Checks that the Sitecore APIs LiveCheck needs answer as expected in this environment. It reads only, and the
        result contains no content, IDs or URLs.
      </p>
      <div>
        <Button size="sm" onClick={() => void run()} disabled={busy}>
          {busy ? "Checking…" : "Run connection check"}
        </Button>
      </div>
      {!site && <p className="text-sm text-danger-fg">No site with a home page was found, so the probes that need one will fail.</p>}
      {probes.length > 0 && (
        <textarea
          readOnly
          aria-label="Connection check result"
          className="h-96 w-full rounded border border-border-color p-2 font-mono text-xs"
          value={probes.map((p) => `${p.ok ? "OK  " : "FAIL"} ${p.name}\n     ${p.detail}`).join("\n")}
        />
      )}
    </div>
  );
}

function SiteApp() {
  const client = useMarketplaceClient();
  const { live, preview } = useContextIds();
  const api = useMemo(() => (live && preview ? createApi(client, { live, preview }) : undefined), [client, live, preview]);
  const [sites, setSites] = useState<SiteOption[]>();
  const [error, setError] = useState<string>();
  const [troubleshooting, setTroubleshooting] = useState(false);

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    listSites(client, live)
      .then((list) => !cancelled && setSites(list))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [client, live]);

  if (!api || !live || !preview) return <AccessNotice />;
  if (!sites && !error) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="flex flex-col gap-6">
      {troubleshooting ? (
        <section className="flex flex-col gap-3">
          <div>
            <Button size="sm" variant="outline" onClick={() => setTroubleshooting(false)}>
              Back to site check
            </Button>
          </div>
          <h2 className="text-lg font-semibold">Troubleshooting</h2>
          <ConnectionCheck api={api} ids={{ live, preview }} sites={sites ?? []} />
        </section>
      ) : error ? (
        <Alert variant="danger">
          <AlertDescription>
            <p>Your sites could not be read: {error}</p>
            <p className="mt-2">Refresh the page. If it happens again, run the connection check to find the cause.</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => setTroubleshooting(true)}>
              Open troubleshooting
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Hidden, not removed, so opening troubleshooting keeps the results of a check. */}
      <div hidden={troubleshooting}>
        {sites &&
          (sites.length > 0 ? (
            <SiteCheck api={api} contextId={live} sites={sites} />
          ) : (
            <p className="text-sm">There are no sites in this environment.</p>
          ))}
      </div>

      {!troubleshooting && !error && (
        <footer className="border-t border-border-color pt-3 text-xs text-subtle-text">
          Something not working?{" "}
          <button type="button" className="text-primary-fg underline" onClick={() => setTroubleshooting(true)}>
            Troubleshooting
          </button>
        </footer>
      )}
    </div>
  );
}

export default function SitePage() {
  return (
    <main className="min-h-screen bg-subtle-bg p-6">
      <div className="mx-auto max-w-7xl">
      <h1 className="text-2xl font-semibold">Is your content live?</h1>
      <p className="mb-5 text-sm text-subtle-text">See what still needs publishing, and why.</p>
      <AppShell>
        <SiteApp />
      </AppShell>
      </div>
    </main>
  );
}
