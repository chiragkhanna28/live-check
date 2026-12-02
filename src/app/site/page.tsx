"use client";

import { mdiFileSearchOutline, mdiMagnifyScan, mdiStop, mdiStethoscope, mdiArrowLeft } from "@mdi/js";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessNotice } from "@/components/access-notice";
import { Logo } from "@/components/logo";
import { LEVEL_STEP, PageTree } from "@/components/page-tree";
import { PageView } from "@/components/page-view";
import { AppShell } from "@/components/providers/app-shell";
import { useContextIds, useMarketplaceClient } from "@/components/providers/marketplace";
import { SiteResults } from "@/components/site-results";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyStates } from "@/components/ui/empty-states";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { APP } from "@/lib/app-info";
import { type Api, createApi } from "@/lib/api";
import { checkPage } from "@/lib/check-page";
import { type Probe, runDiagnostics } from "@/lib/diagnostics";
import { Icon } from "@/lib/icon";
import { normalizeId } from "@/lib/layout";
import { quickStates } from "@/lib/quick-state";
import { SCAN_WINDOW_MS, createReads } from "@/lib/reads";
import { rootCauses } from "@/lib/report";
import { ResultStore } from "@/lib/result-store";
import { type ScanJob, type ScanProgress, runScan } from "@/lib/scan";
import { type PageNode, type SiteOption, listChildren, listSites, walkPages } from "@/lib/site";

/** Safety limit for one scan, per language. */
const PAGE_LIMIT = 5000;

interface Scan extends ScanProgress {
  phase: "running" | "done" | "stopped";
  truncated: boolean;
  /** "pageId|language" of the pages in this scan; pages opened on their own are not part of it. */
  scope: ReadonlySet<string>;
}

/** First status of pages that became visible; their content is checked when they are selected. */
function showPages(api: Api, store: ResultStore, pages: PageNode[], language: string) {
  const ids = pages.filter((p) => p.hasPresentation && !store.get(p.id, language)).map((p) => p.id);
  if (ids.length === 0) return;
  void quickStates(createReads(api), ids, language).then((states) => store.setQuick(states, language));
}

function SiteCheck({ api, previewId, contextId, sites }: { api: Api; previewId: string; contextId: string; sites: SiteOption[] }) {
  const client = useMarketplaceClient();
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const site = sites.find((s) => s.id === siteId);
  const [chosen, setChosen] = useState<string>();
  /** The one language of the page tree and of the page shown. */
  const language = chosen && site?.languages.includes(chosen) ? chosen : (site?.languages[0] ?? "en");
  const severalLanguages = (site?.languages.length ?? 0) > 1;
  const languageName = (code: string) => {
    const name = site?.languageNames[code];
    return name && name !== code ? `${name} (${code})` : code;
  };
  const [allLanguages, setAllLanguages] = useState(false);
  /** The languages of a scan. */
  const languages = allLanguages && site ? site.languages : [language];
  const [tree, setTree] = useState<{ key: string; children?: PageNode[]; error?: string }>();
  const [selected, setSelected] = useState<PageNode>();
  /** Where a scan starts: the page last selected in the tree, or Home. */
  const [start, setStart] = useState<PageNode>();
  const [includeBelow, setIncludeBelow] = useState(true);
  const [scan, setScan] = useState<Scan>();
  const [store, setStore] = useState(() => new ResultStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | undefined>(undefined);

  const homeId = site?.homePageId;
  const root: PageNode | undefined = homeId
    ? { id: homeId, name: "Home", hasChildren: true, hasPresentation: true }
    : undefined;
  const treeKey = `${siteId}|${language}`;
  const running = scan?.phase === "running";

  useEffect(() => {
    if (!homeId) return;
    let cancelled = false;
    listChildren(client, contextId, siteId, homeId, language)
      .then((children) => {
        if (cancelled) return;
        setTree({ key: treeKey, children });
        const home: PageNode = { id: homeId, name: "Home", hasChildren: true, hasPresentation: true };
        showPages(api, store, [home, ...children.slice(0, LEVEL_STEP)], language);
      })
      .catch((e: Error) => !cancelled && setTree({ key: treeKey, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [client, contextId, homeId, siteId, treeKey, language, api, store]);

  // Leaving the page stops a running check.
  useEffect(() => () => abort.current?.abort(), []);

  const siteName = site?.name;

  async function checkOne(page: PageNode, lang: string, again = false) {
    if (!siteName || !homeId || !page.hasPresentation) return;
    const entry = store.get(page.id, lang);
    if (entry?.checking || (entry?.result && !again)) return;
    store.setChecking(page.id, lang, true);
    const name = page.displayName || page.name;
    try {
      store.setResult(await checkPage(api, { id: page.id, name, siteName, homeId }, lang), true);
    } catch (e) {
      store.setFailure(page.id, page.path ?? name, lang, (e as Error).message, true);
    }
  }

  function open(page: PageNode, lang = language) {
    setSelected(page);
    setChosen(lang);
    void checkOne(page, lang);
  }

  function changeLanguage(code: string) {
    setChosen(code);
    if (selected) void checkOne(selected, code);
  }

  async function runScanFrom(from: PageNode) {
    if (!siteName || !homeId || !root) return;
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    const started = new Date().toISOString();
    const scanApi = createApi(client, { live: contextId, preview: previewId }, false, signal);
    const reads = createReads(scanApi, SCAN_WINDOW_MS);
    setError(undefined);
    setSelected(undefined);
    if (from.id === root.id && includeBelow) store.clear();
    const scope = new Set<string>();
    let progress: Scan = { phase: "running", done: 0, found: 0, listed: false, truncated: false, scope };
    setScan(progress);

    // A page can exist in one language only, so pages are listed per language.
    async function* jobs(): AsyncGenerator<ScanJob> {
      for (const lang of languages) {
        let count = 0;
        const pages = includeBelow ? walkPages(client, contextId, siteId, from, lang, signal) : [from];
        for await (const page of pages) {
          if (++count > PAGE_LIMIT) {
            progress = { ...progress, truncated: true };
            break;
          }
          scope.add(`${normalizeId(page.id)}|${lang}`);
          const name = page.displayName || page.name;
          yield { page: { id: page.id, name, path: page.path, siteName: siteName as string, homeId: homeId as string }, language: lang };
        }
      }
    }
    let shown = 0;
    try {
      await runScan(
        jobs(),
        async (job) => {
          // Opened by the user during this scan: already checked.
          const known = store.get(job.page.id, job.language)?.result;
          return known && known.checkedAt >= started ? known : checkPage(scanApi, job.page, job.language, new Date(), reads);
        },
        {
          result: (r) => store.setResult(r),
          failure: (job, e) => store.setFailure(job.page.id, job.page.path ?? job.page.name, job.language, e.message),
          progress: (p) => {
            progress = { ...progress, ...p };
            // A few updates per second are enough.
            if (!p.listed && Date.now() - shown < 250) return;
            shown = Date.now();
            setScan(progress);
          },
        },
        signal,
      );
      setScan({ ...progress, phase: signal.aborted ? "stopped" : "done" });
    } catch (e) {
      controller.abort();
      setError((e as Error).message);
      setScan({ ...progress, phase: "stopped" });
    }
  }

  const scope = scan?.scope;
  const scanned = useMemo(
    () => (scope ? snapshot.results.filter((r) => scope.has(`${r.page.id}|${r.language}`)) : []),
    [scope, snapshot],
  );
  // Which pages an item affects is worked out when a scan is over, not for every page of it.
  const causes = useMemo(() => (running ? [] : rootCauses(scanned)), [running, scanned]);
  const affected = useMemo(() => new Map(causes.map((c) => [`${c.item.id}|${c.language}`, c.pages.length])), [causes]);
  const stateFor = (pageId: string) => {
    const entry = snapshot.get(pageId, language);
    return entry?.checking ? "checking" : (entry?.state ?? entry?.quick);
  };
  const from = start ?? root;
  const fromHome = !from || !root || normalizeId(from.id) === normalizeId(root.id);

  function checkNow() {
    if (!from) return;
    if (includeBelow || allLanguages) return void runScanFrom(from);
    // One page in one language: its result is the whole answer.
    setSelected(from);
    void checkOne(from, language, true);
  }
  const hasOverview = Boolean(scan);

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
      <aside className="self-start lg:sticky lg:top-6">
       <Card style="outline" padding="md" className="gap-4 rounded-2xl shadow-sm hover:shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">
            <h2>What to check</h2>
          </CardTitle>
        </CardHeader>
        <div className="flex flex-col gap-1">
          <Label className="text-sm font-semibold">Site</Label>
          <Select
            value={siteId}
            disabled={running}
            onValueChange={(value) => {
              setSiteId(value);
              setChosen(undefined);
              setAllLanguages(false);
              setSelected(undefined);
              setStart(undefined);
              setScan(undefined);
              setError(undefined);
              setStore(new ResultStore());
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

        {severalLanguages && (
          <div className="flex flex-col gap-1">
            <Label className="text-sm font-semibold">Language</Label>
            <Select value={language} onValueChange={changeLanguage}>
              <SelectTrigger size="sm" className="w-full" aria-label="Language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {site?.languages.map((code) => (
                  <SelectItem key={code} value={code}>
                    {languageName(code)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <Separator />
        <p className="-mb-2 text-sm">
          <span className="font-semibold">Pages</span>
          {severalLanguages && <span className="text-subtle-text"> · status in {languageName(language)}</span>}
        </p>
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
          <div className="-mx-2 max-h-[46vh] overflow-y-auto px-2">
            <PageTree
              key={treeKey}
              client={client}
              contextId={contextId}
              siteId={siteId}
              language={language}
              root={root}
              rootChildren={tree.children}
              selectedId={selected?.id}
              onSelect={(page) => {
                // The running scan keeps its own start.
                if (!running) setStart(page);
                open(page, language);
              }}
              stateFor={stateFor}
              onShow={(pages) => showPages(api, store, pages, language)}
            />
          </div>
        )}
        {from && (
          <div className="flex flex-col gap-2 rounded-xl bg-subtle-bg p-3 text-base">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate">
                <span className="text-subtle-text">Scan from:</span>{" "}
                <span className="font-semibold" title={from.path}>
                  {from.displayName || from.name}
                </span>
              </p>
              {!fromHome && !running && (
                <Button type="button" variant="link" size="xs" className="shrink-0 text-primary-fg" onClick={() => setStart(undefined)}>
                  Use Home
                </Button>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox checked={includeBelow} disabled={running} onCheckedChange={(checked) => setIncludeBelow(checked === true)} />
              Include pages below
            </label>
            {severalLanguages && (
              <label className="flex cursor-pointer items-center gap-2.5">
                <Checkbox checked={allLanguages} disabled={running} onCheckedChange={(checked) => setAllLanguages(checked === true)} />
                Check all languages
              </label>
            )}
          </div>
        )}
        {running ? (
          <Button variant="outline" colorScheme="neutral" onClick={() => abort.current?.abort()}>
            <Icon path={mdiStop} aria-hidden />
            Stop
          </Button>
        ) : (
          <Button onClick={checkNow} disabled={!from || (!includeBelow && !from.hasPresentation)}>
            <Icon path={mdiMagnifyScan} aria-hidden />
            Check now
          </Button>
        )}
       </Card>
      </aside>

      <section className="flex min-w-0 flex-col gap-4">
        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {scan && (
          <div className="flex flex-col gap-2 rounded-xl border border-border-color bg-body-bg px-4 py-3" role="status">
            <p className="text-base">
              {scan.phase === "running"
                ? `Checked ${scan.done} of ${scan.found}${scan.listed ? "" : " found so far"}…`
                : `${scan.phase === "done" ? "Finished" : "Stopped"}: ${scan.done} checked`}
            </p>
            {running && <Progress value={scan.found ? Math.round((100 * scan.done) / scan.found) : 0} />}
            {scan.truncated && (
              <p className="text-xs text-warning-fg">
                Only the first {PAGE_LIMIT} pages per language are checked. Scan from a section to check the rest.
              </p>
            )}
          </div>
        )}

        {/* Hidden, not removed, so the list keeps its search, filter and position. */}
        {hasOverview && scanned.length + snapshot.failures.length > 0 && (
          <div hidden={Boolean(selected)}>
            <SiteResults
              results={scanned}
              failures={snapshot.failures}
              siteName={siteName ?? "site"}
              running={running}
              showLanguage={severalLanguages}
              causes={causes}
              onOpen={(r) =>
                open({ id: r.page.id, name: r.page.name, path: r.page.path, hasChildren: false, hasPresentation: true }, r.language)
              }
            />
          </div>
        )}
        {selected ? (
          <PageView
            key={selected.id}
            page={selected}
            entry={snapshot.get(selected.id, language)}
            languageLabel={severalLanguages ? languageName(language) : undefined}
            sharedPages={(id) => affected.get(`${id}|${language}`) ?? 1}
            onCheck={() => void checkOne(selected, language, true)}
            onBack={hasOverview ? () => setSelected(undefined) : undefined}
          />
        ) : (
          !scan &&
          !error && (
            <Card style="outline" className="lc-rise items-center rounded-2xl py-14 hover:shadow-none">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-primary-bg text-primary-fg">
                <Icon path={mdiFileSearchOutline} className="size-8" aria-hidden />
              </span>
              <EmptyStates
                showImage={false}
                className="h-auto"
                title="Ready when you are"
                description="Select a page to see what is live and what needs publishing, or scan from the page shown under Scan from."
                actions={
                  <Button variant="outline" disabled={!from || (!includeBelow && !from.hasPresentation)} onClick={checkNow}>
                    <Icon path={mdiMagnifyScan} aria-hidden />
                    Check from {from?.displayName || from?.name || "Home"}
                  </Button>
                }
              />
            </Card>
          )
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
    <Card style="outline" className="max-w-3xl gap-4 rounded-2xl hover:shadow-none">
     <CardContent className="flex flex-col gap-4">
      <p className="text-base">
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
          className="h-96 w-full rounded-lg border border-border-color bg-subtle-bg p-3 font-mono text-xs"
          value={probes.map((p) => `${p.ok ? "OK  " : "FAIL"} ${p.name}\n     ${p.detail}`).join("\n")}
        />
      )}
     </CardContent>
    </Card>
  );
}

function SiteApp() {
  const client = useMarketplaceClient();
  const { live, preview } = useContextIds();
  // Pages opened by the user go before those of a running scan.
  const api = useMemo(() => (live && preview ? createApi(client, { live, preview }, true) : undefined), [client, live, preview]);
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
            <Button size="sm" variant="outline" colorScheme="neutral" onClick={() => setTroubleshooting(false)}>
              <Icon path={mdiArrowLeft} aria-hidden />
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
            <SiteCheck api={api} previewId={preview} contextId={live} sites={sites} />
          ) : (
            <p className="text-sm">There are no sites in this environment.</p>
          ))}
      </div>

      {!troubleshooting && !error && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3 text-xs text-subtle-text">
          <span>
            {APP.name} {APP.version} by {APP.publisher} · Support: <span className="select-all">{APP.contactEmail}</span>
          </span>
          <Button size="xs" variant="ghost" colorScheme="neutral" onClick={() => setTroubleshooting(true)}>
            <Icon path={mdiStethoscope} aria-hidden />
            Troubleshooting
          </Button>
        </footer>
      )}
    </div>
  );
}

export default function SitePage() {
  return (
    <main className="lc-canvas min-h-screen p-4 sm:p-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex items-center gap-3">
          <Logo className="size-11" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">Is your content live?</h1>
            <p className="text-base text-subtle-text">See what still needs publishing, and why.</p>
          </div>
          <ThemeToggle />
        </header>
        <AppShell>
          <SiteApp />
        </AppShell>
      </div>
    </main>
  );
}
