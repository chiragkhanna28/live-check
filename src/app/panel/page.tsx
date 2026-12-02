"use client";

import type { PagesContext } from "@sitecore-marketplace-sdk/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mdiRefresh } from "@mdi/js";
import { AccessNotice } from "@/components/access-notice";
import { Logo } from "@/components/logo";
import { PageResultView } from "@/components/page-result";
import { AppShell } from "@/components/providers/app-shell";
import { useContextIds, useMarketplaceClient } from "@/components/providers/marketplace";
import { StatusBadge } from "@/components/status-badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyStates } from "@/components/ui/empty-states";
import { Skeleton } from "@/components/ui/skeleton";
import { createApi } from "@/lib/api";
import { Icon } from "@/lib/icon";
import { type PageRef, type PageResult, checkPage } from "@/lib/check-page";
import { pageStatus } from "@/lib/summary";
import { cn } from "@/lib/utils";

/** Wait after the last edit before checking, so a burst of edits makes one check. */
const EDIT_DEBOUNCE_MS = 4000;

type LanguageResult = { result: PageResult } | { error: string };

function Panel() {
  const client = useMarketplaceClient();
  const { live, preview } = useContextIds();
  const api = useMemo(
    () => (live && preview ? createApi(client, { live, preview }) : undefined),
    [client, live, preview],
  );
  const [pages, setPages] = useState<PagesContext>();
  const [results, setResults] = useState<Record<string, LanguageResult>>({});
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [changed, setChanged] = useState(false);
  /** Increases with every check; results of an older one are dropped. */
  const run = useRef(0);

  const info = pages?.pageInfo;
  const site = pages?.siteInfo;
  const pageId = info?.id;
  const pageName = info?.displayName ?? info?.name ?? "This page";
  const siteName = site?.name;
  const homeId = site?.startItemId;
  const language = info?.language;
  const languages = [
    ...new Set(
      [language, ...(site?.supportedLanguages ?? []), ...(site?.languages ?? [])].filter((l): l is string => Boolean(l)),
    ),
  ];

  const check = useCallback(
    async (list: string[]) => {
      if (!api || !pageId || !siteName || !homeId) return;
      const id = ++run.current;
      const ref: PageRef = { id: pageId, name: pageName, siteName, homeId };
      setChanged(false);
      for (const lang of list) {
        setBusy(lang);
        let outcome: LanguageResult;
        try {
          outcome = { result: await checkPage(api, ref, lang) };
        } catch (e) {
          outcome = { error: (e as Error).message };
        }
        if (id !== run.current) return;
        setResults((prev) => ({ ...prev, [lang]: outcome }));
      }
      setBusy(undefined);
    },
    [api, pageId, pageName, siteName, homeId],
  );

  // Always call the latest check from handlers registered once.
  const recheck = useRef(() => {});
  useEffect(() => {
    recheck.current = () => {
      if (language) void check([language]);
    };
  }, [check, language]);

  useEffect(() => {
    void client.query("pages.context", { subscribe: true, onSuccess: (data) => setPages(data) });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onEdit = () => {
      setChanged(true);
      clearTimeout(timer);
      timer = setTimeout(() => recheck.current(), EDIT_DEBOUNCE_MS);
    };
    const offLayout = client.subscribe("pages.content.layoutUpdated", { onData: onEdit });
    const offFields = client.subscribe("pages.content.fieldsUpdated", { onData: onEdit });
    return () => {
      clearTimeout(timer);
      offLayout();
      offFields();
    };
  }, [client]);

  // A different page or language was opened: start over.
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    const key = pageId && language ? `${pageId}|${language}` : undefined;
    if (!key || !language || !api || !siteName || !homeId || key === opened.current) return;
    opened.current = key;
    setResults({});
    setSelected(undefined);
    void check([language]);
  }, [api, check, homeId, language, pageId, siteName]);

  if (!api) return <AccessNotice />;
  if (!pageId || !language) return <EmptyStates showImage={false} className="py-10" title="No page open" description="Open a page in Page Builder to check it." actions={<></>} />;
  if (!siteName || !homeId) {
    return (
      <Alert variant="warning">
        <AlertDescription>
          SitecoreAI did not say which site this page belongs to, so it can&apos;t be checked.
        </AlertDescription>
      </Alert>
    );
  }

  const shown = selected ?? language;
  const current = results[shown];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-subtle-text">Is this page live?</p>
          <h2 className="text-xl font-semibold break-words">{pageName}</h2>
        </div>
        <Button size="sm" variant="outline" colorScheme="primary" onClick={() => void check([shown])} disabled={Boolean(busy)}>
          <Icon path={mdiRefresh} aria-hidden />
          {busy ? `Checking ${busy}…` : "Check again"}
        </Button>
      </div>

      {languages.length > 1 && (
        <section aria-label="Languages">
        <Card style="outline" padding="sm" className="gap-2 rounded-xl hover:shadow-none">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Languages</h2>
            <Button size="xs" variant="ghost" onClick={() => void check(languages)} disabled={Boolean(busy)}>
              Check all
            </Button>
          </div>
          <ul>
            {languages.map((lang) => {
              const r = results[lang];
              return (
                <li key={lang}>
                  <button
                    type="button"
                    aria-pressed={lang === shown}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-subtle-bg focus-visible:outline-2 focus-visible:outline-primary",
                      lang === shown && "bg-primary-bg font-semibold",
                    )}
                    onClick={() => {
                      setSelected(lang);
                      if (!r && !busy) void check([lang]);
                    }}
                  >
                    <span>{lang}</span>
                    {busy === lang ? (
                      <span className="text-xs text-subtle-text">Checking…</span>
                    ) : !r ? (
                      <span className="text-xs text-subtle-text">Not checked</span>
                    ) : "error" in r ? (
                      <span className="text-xs text-danger-fg">Failed</span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <StatusBadge status={pageStatus(r.result)} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
        </section>
      )}

      {changed && (
        <p className="text-xs text-subtle-text" role="status">
          Page changed. Checking again in a few seconds.
        </p>
      )}
      {!current && busy && (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
      {current && "error" in current && (
        <Alert variant="danger">
          <AlertDescription>{current.error}</AlertDescription>
        </Alert>
      )}
      {current && "result" in current && (
        <PageResultView key={`${shown}|${current.result.checkedAt}`} result={current.result} />
      )}
    </div>
  );
}

export default function PanelPage() {
  return (
    <main className="lc-canvas min-h-screen p-3">
      <div className="mb-3 flex items-center gap-2">
        <Logo className="size-7" />
        <h1 className="flex-1 text-md font-semibold">LiveCheck</h1>
        <ThemeToggle />
      </div>
      <AppShell>
        <Panel />
      </AppShell>
    </main>
  );
}
