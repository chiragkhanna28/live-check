"use client";

import { mdiChevronRight, mdiDownload } from "@mdi/js";
import { useState } from "react";
import { PageResultView } from "@/components/page-result";
import { STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { PageResult } from "@/lib/check-page";
import { Icon } from "@/lib/icon";
import { type CheckFailure, csvReport, rootCauses } from "@/lib/report";
import { NEEDS_PUBLISHING, pageStatus, plural, summarize } from "@/lib/summary";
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
}: {
  results: PageResult[];
  failures: CheckFailure[];
  siteName: string;
  running: boolean;
  showLanguage: boolean;
}) {
  const [group, setGroup] = useState<GroupId>("all");
  const counts = new Map(GROUPS.map((g) => [g.id, results.filter((r) => g.statuses.includes(r.status)).length]));
  const causes = rootCauses(results);
  const pagesAffected = new Map(causes.map((c) => [`${c.item.id}|${c.language}`, c.pages.length]));
  const shared = causes.filter((c) => c.pages.length > 1);

  const statuses = GROUPS.find((g) => g.id === group)?.statuses;
  const shown = results
    .filter((r) => !statuses || statuses.includes(r.status))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  // The worst page opens by itself, so the answer is visible without a click.
  const opened = !running ? shown.find((r) => r.status !== "live" && r.status !== "no-version") : undefined;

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{running ? "Results so far" : headline}</h2>
        <Button size="sm" variant="outline" onClick={() => download(csvReport(results, failures), `livecheck-${siteName}.csv`)}>
          <Icon path={mdiDownload} aria-hidden />
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {GROUPS.filter((g) => g.id === "live" || g.id === "publish" || counts.get(g.id)).map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={group === g.id}
            onClick={() => setGroup(group === g.id ? "all" : g.id)}
            className={cn(
              "flex items-center gap-3 rounded-xl border bg-body-bg p-4 text-left shadow-xs transition-shadow hover:shadow-md",
              group === g.id ? "border-primary bg-primary-bg" : "border-border-color",
            )}
          >
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full",
                counts.get(g.id) ? STATUS_STYLE[g.look].tint : "bg-neutral-bg",
                counts.get(g.id) ? STATUS_STYLE[g.look].text : "text-subtle-text",
              )}
            >
              <Icon path={STATUS_STYLE[g.look].icon} className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-2xl leading-tight font-semibold">{counts.get(g.id)}</span>
              <span className="block text-sm font-semibold">{g.label}</span>
              <span className="block text-xs text-subtle-text">{g.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {group !== "all" && (
        <p className="text-sm">
          Showing one group.{" "}
          <button type="button" className="text-primary-fg underline" onClick={() => setGroup("all")}>
            Show all pages
          </button>
        </p>
      )}

      {shared.length > 0 && (
        <section className="rounded-xl border border-border-color bg-body-bg p-4 shadow-xs">
          <h3 className="text-md font-semibold">Fix once, update several pages</h3>
          <p className="text-xs text-subtle-text">These items are shared by more than one page.</p>
          <ul>
            {shared.slice(0, 5).map((c) => (
              <li key={`${c.item.id}|${c.language}`} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-semibold">{c.item.name}</span>
                {showLanguage && <span className="text-subtle-text">{c.language}</span>}
                <span className="text-subtle-text">on {plural(c.pages.length, "page")}</span>
                <StatusBadge status={c.item.status} />
              </li>
            ))}
          </ul>
          {shared.length > 5 && <p className="text-xs text-subtle-text">{shared.length - 5} more in the CSV.</p>}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h3 className="text-md font-semibold">Pages</h3>
        {shown.map((r) => (
          <details
            key={`${r.page.id}|${r.language}|${r.checkedAt}|${r === opened}`}
            open={r === opened}
            className="group overflow-hidden rounded-xl border border-border-color bg-body-bg shadow-xs"
          >
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-subtle-bg">
              <Icon path={mdiChevronRight} className="size-5 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-md font-semibold">
                  {r.page.name}
                  {showLanguage && <span className="ml-2 text-sm font-normal text-subtle-text">{r.language}</span>}
                </span>
                <span className="block text-xs text-subtle-text">{summarize(r).headline}</span>
              </span>
              <StatusBadge status={pageStatus(r)} />
            </summary>
            <div className="border-t border-border-color bg-subtle-bg p-4">
              <PageResultView result={r} sharedPages={(id) => pagesAffected.get(`${id}|${r.language}`) ?? 1} />
            </div>
          </details>
        ))}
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
