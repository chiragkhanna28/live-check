"use client";

import { mdiChevronLeft, mdiChevronRight, mdiDownload, mdiMagnify } from "@mdi/js";
import { useMemo, useState } from "react";
import { PageStateIcon, PageStateText } from "@/components/page-state-label";
import { STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CircularProgress } from "@/components/ui/circular-progress";
import { EmptyStates } from "@/components/ui/empty-states";
import { SearchInput, SearchInputClearButton, SearchInputField, SearchInputLeftElement, SearchInputRightElement } from "@/components/ui/search-input";
import type { PageResult } from "@/lib/check-page";
import { Icon } from "@/lib/icon";
import { locationText, pageState } from "@/lib/page-state";
import { type CheckFailure, type RootCause, csvReport } from "@/lib/report";
import { NEEDS_PUBLISHING, plural } from "@/lib/summary";
import { cn } from "@/lib/utils";
import { STATUS_ORDER, type Status } from "@/lib/verdict";

type GroupId = "all" | "live" | "publish" | "waiting" | "language" | "unknown";
const GROUPS: { id: Exclude<GroupId, "all">; label: string; hint: string; statuses: Status[]; look: Status }[] = [
  {
    id: "publish",
    label: "Needs publishing",
    hint: "Visitors see old or missing content",
    statuses: NEEDS_PUBLISHING,
    look: "not-published",
  },
  { id: "waiting", label: "Waiting", hint: "Can't be published yet", statuses: ["waiting"], look: "waiting" },
  { id: "language", label: "Not in this language", hint: "Nothing to publish", statuses: ["no-version"], look: "no-version" },
  { id: "unknown", label: "Couldn't check", hint: "Open the page for details", statuses: ["unknown"], look: "unknown" },
  { id: "live", label: "Up to date", hint: "Visitors see the latest", statuses: ["live"], look: "live" },
];

/** Rows on one page of the list: the list never grows with the site. */
const ROWS = 20;
const SHARED_ROWS = 3;

function download(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name.replace(/[^A-Za-z0-9._-]+/g, "-") }).click();
  URL.revokeObjectURL(url);
}

export function SiteResults({
  results,
  failures,
  siteName,
  running,
  showLanguage,
  causes,
  onOpen,
}: {
  results: PageResult[];
  failures: CheckFailure[];
  siteName: string;
  running: boolean;
  showLanguage: boolean;
  causes: RootCause[];
  onOpen: (r: PageResult) => void;
}) {
  const [group, setGroup] = useState<GroupId>("all");
  const [search, setSearch] = useState("");
  const [at, setAt] = useState(0);
  const [allShared, setAllShared] = useState(false);
  const counts = useMemo(
    () => new Map(GROUPS.map((g) => [g.id, results.filter((r) => g.statuses.includes(r.status)).length])),
    [results],
  );
  const shared = causes.filter((c) => c.pages.length > 1);

  const matching = useMemo(() => {
    const statuses = GROUPS.find((g) => g.id === group)?.statuses;
    const words = search.trim().toLowerCase();
    return results
      .filter((r) => !statuses || statuses.includes(r.status))
      .filter((r) => !words || r.page.name.toLowerCase().includes(words) || r.page.path.toLowerCase().includes(words))
      .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  }, [results, group, search]);
  const last = Math.max(0, Math.ceil(matching.length / ROWS) - 1);
  const current = Math.min(at, last);
  const choose = (id: GroupId) => {
    setGroup(id);
    setAt(0);
  };

  // Rounded down, so 100% always means all of them.
  const total = results.length + failures.length;
  const share = total === 0 ? 0 : Math.floor((100 * (counts.get("live") ?? 0)) / total);
  const unchecked = (counts.get("unknown") ?? 0) + failures.length;
  const toPublish = counts.get("publish") ?? 0;
  const waiting = counts.get("waiting") ?? 0;
  // A page counts once per language, so say what is counted when there are several.
  const unit = showLanguage ? "page version" : "page";
  const headline =
    toPublish > 0
      ? `${plural(toPublish, unit)} ${toPublish === 1 ? "needs" : "need"} publishing`
      : waiting > 0
        ? `${plural(waiting, unit)} waiting, nothing to publish yet`
        : unchecked > 0
          ? `${plural(unchecked, unit)} couldn't be fully checked`
          : "Everything is live";

  return (
    <div className="flex flex-col gap-5">
      <Card style="outline" padding="md" className="flex-row flex-wrap items-center gap-5 rounded-2xl hover:shadow-none">
        <div className="relative flex shrink-0 items-center justify-center">
          <CircularProgress
            value={share}
            size={84}
            thickness={9}
            capIsRound
            aria-label={`${share}% up to date`}
            className="[&_[data-slot=circular-progress-indicator]]:stroke-success [&_[data-slot=circular-progress-track]]:stroke-neutral-bg"
          />
          <span className="absolute text-lg font-semibold" aria-hidden>
            {share}%
          </span>
        </div>
        <div className="min-w-48 flex-1">
          <h2 className="text-2xl font-semibold tracking-tight">{running ? "Results so far" : headline}</h2>
          <p className="text-base text-subtle-text">
            {counts.get("live") ?? 0} of {plural(total, unit)} up to date
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => download(csvReport(results, failures), `livecheck-${siteName}.csv`)}>
          <Icon path={mdiDownload} aria-hidden />
          Export CSV
        </Button>
      </Card>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {GROUPS.filter((g) => g.id === "live" || g.id === "publish" || counts.get(g.id)).map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={group === g.id}
            onClick={() => choose(group === g.id ? "all" : g.id)}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-2xl border p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary",
              group === g.id ? "border-primary bg-primary-bg" : "border-border-color bg-body-bg",
            )}
          >
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl",
                counts.get(g.id) ? STATUS_STYLE[g.look].tint : "bg-neutral-bg",
                counts.get(g.id) ? STATUS_STYLE[g.look].text : "text-subtle-text",
              )}
            >
              <Icon path={STATUS_STYLE[g.look].icon} className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-3xl leading-tight font-semibold">{counts.get(g.id)}</span>
              <span className="block text-sm font-semibold">{g.label}</span>
              <span className="block text-xs text-subtle-text">{g.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {group !== "all" && (
        <p className="text-sm">
          Showing one group.{" "}
          <Button variant="link" size="xs" className="text-primary-fg" onClick={() => choose("all")}>
            Show all pages
          </Button>
        </p>
      )}

      {shared.length > 0 && (
        <section className="rounded-2xl border border-border-color bg-body-bg p-5 shadow-sm">
          <h3 className="text-md font-semibold">Fix once, update several pages</h3>
          <p className="text-xs text-subtle-text">These items are shared by more than one page.</p>
          <ul>
            {shared.slice(0, allShared ? undefined : SHARED_ROWS).map((c) => (
              <li key={`${c.item.id}|${c.language}`} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                <span className="font-semibold">{c.item.name}</span>
                {showLanguage && <span className="text-subtle-text">{c.language}</span>}
                <span className="text-subtle-text">on {plural(c.pages.length, "page")}</span>
                <StatusBadge status={c.item.status} />
              </li>
            ))}
          </ul>
          {shared.length > SHARED_ROWS && (
            <Button variant="link" size="xs" className="px-0 text-primary-fg" onClick={() => setAllShared(!allShared)}>
              {allShared ? "Show fewer" : `Show all ${shared.length}`}
            </Button>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-md font-semibold">
            Pages <span className="text-sm font-normal text-subtle-text">({matching.length})</span>
          </h3>
          <SearchInput className="w-full sm:w-72">
            <SearchInputLeftElement>
              <Icon path={mdiMagnify} aria-hidden />
            </SearchInputLeftElement>
            <SearchInputField
              aria-label="Find a page"
              placeholder="Find a page"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setAt(0);
              }}
            />
            {search && (
              <SearchInputRightElement>
                <SearchInputClearButton
                  onClear={() => {
                    setSearch("");
                    setAt(0);
                  }}
                />
              </SearchInputRightElement>
            )}
          </SearchInput>
        </div>
        {matching.length > 0 && (
          <ul className="overflow-hidden rounded-2xl border border-border-color bg-body-bg shadow-sm">
            {matching.slice(current * ROWS, (current + 1) * ROWS).map((r) => {
              const state = pageState(r);
              return (
                <li key={`${r.page.id}|${r.language}`} className="border-t border-border-color first:border-t-0">
                  <button
                    type="button"
                    onClick={() => onOpen(r)}
                    className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-subtle-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                  >
                    <PageStateIcon state={state} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {r.page.name}
                        {showLanguage && <span className="ml-2 font-normal text-subtle-text">{r.language}</span>}
                      </span>
                      <span className="block truncate text-xs text-subtle-text">{locationText(r.page.path, r.page.sitePath)}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <PageStateText state={state} />
                      {state.detail && <span className="block text-xs text-subtle-text">{state.detail}</span>}
                    </span>
                    <Icon path={mdiChevronRight} className="size-5 shrink-0 text-subtle-text" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {matching.length === 0 && results.length > 0 && (
          <EmptyStates
            showImage={false}
            className="rounded-2xl border border-border-color bg-body-bg py-8"
            title="No pages match"
            description="Try a different search or group."
            actions={
              <Button
                variant="link"
                className="text-primary-fg"
                onClick={() => {
                  setSearch("");
                  choose("all");
                }}
              >
                Show all pages
              </Button>
            }
          />
        )}
        {last > 0 && (
          <nav className="flex items-center justify-between gap-2 text-sm" aria-label="Pages of the list">
            <span className="text-subtle-text">
              {current * ROWS + 1}–{Math.min(matching.length, (current + 1) * ROWS)} of {matching.length}
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" disabled={current === 0} onClick={() => setAt(current - 1)}>
                <Icon path={mdiChevronLeft} aria-hidden />
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={current === last} onClick={() => setAt(current + 1)}>
                Next
                <Icon path={mdiChevronRight} aria-hidden />
              </Button>
            </span>
          </nav>
        )}
        {(group === "all" || group === "unknown") &&
          failures.map((f) => (
            <div key={`${f.page}|${f.language}`} className="rounded-xl border border-border-color bg-body-bg p-4 text-sm">
              <p className="font-semibold">
                {f.page} <span className="font-normal text-subtle-text">{f.language}</span>
              </p>
              <p className="text-danger-fg">This page couldn&apos;t be checked: {f.error}</p>
            </div>
          ))}
      </section>
    </div>
  );
}
