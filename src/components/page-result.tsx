"use client";

import { mdiCheckCircle, mdiContentCopy, mdiEyeOutline, mdiMinus, mdiPencilOutline, mdiPlus, mdiPuzzleOutline, mdiSwapVertical } from "@mdi/js";
import { type ReactNode, useState } from "react";
import { NextStep } from "@/components/next-step";
import { STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ItemResult, PageResult } from "@/lib/check-page";
import type { FieldDifference } from "@/lib/compare";
import { countChanges } from "@/lib/components";
import { type Segment, compareText } from "@/lib/display";
import { type Bunch, type ContentGroup, contentGroups, groupKey, sourceLabel } from "@/lib/groups";
import { Icon } from "@/lib/icon";
import { locationText } from "@/lib/page-state";
import { findings, textReport } from "@/lib/report";
import { cn } from "@/lib/utils";
import { type Summary, plural, readableName, summarize } from "@/lib/summary";
import type { Status } from "@/lib/verdict";

/** Differences shown straight away; the rest open on request. */
const SHOWN_DIFFERENCES = 2;

/** The answer in one look: what needs doing, for the page and for its content. */
function SummaryBanner({ summary }: { summary: Summary }) {
  const style = STATUS_STYLE[summary.status];
  return (
    <div className={cn("flex items-start gap-4 rounded-2xl border border-border-color p-5", style.tint)} role="status">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-body-bg shadow-sm">
        <Icon path={style.icon} className={cn("size-6", style.text)} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className={cn("text-xl font-semibold tracking-tight", style.text)}>{summary.headline}</p>
        <ul className="mt-1 flex flex-col gap-1">
          {summary.lines.map((line) => (
            <li key={line.label} className="flex items-start gap-1.5 text-sm">
              <Icon
                path={STATUS_STYLE[line.status].icon}
                className={cn("mt-0.5 size-4 shrink-0", STATUS_STYLE[line.status].text)}
                aria-hidden
              />
              <span>
                <span className="font-semibold">{line.label}:</span> {line.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Side({
  title,
  icon,
  segments,
  tone,
  empty,
}: {
  title: string;
  icon: string;
  segments: Segment[] | null;
  tone: "live" | "latest";
  /** Shown when there is no value. */
  empty: string;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border-color bg-body-bg">
      <p
        className={cn(
          "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold",
          tone === "live" ? "bg-neutral-bg text-neutral-fg" : "bg-success-bg text-success-fg",
        )}
      >
        <Icon path={icon} className="size-3.5" aria-hidden />
        {title}
      </p>
      <p className="px-3 py-2.5 text-sm break-words whitespace-pre-wrap">
        {!segments?.length ? (
          <span className="text-subtle-text italic">{segments ? "Empty" : empty}</span>
        ) : (
          segments.map((s, i) =>
            s.changed ? (
              <mark
                key={i}
                className={cn(
                  "rounded px-0.5",
                  tone === "live" ? "bg-danger-bg text-danger-fg" : "bg-success-bg text-success-fg",
                )}
              >
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )
        )}
      </p>
    </div>
  );
}

function Difference({ d, label = "Field" }: { d: FieldDifference; label?: string }) {
  const c = compareText(d.live, d.latest);
  const empty = label === "Setting" ? "Not set (default)" : "Nothing here";
  return (
    <div>
      <p className="mb-1.5 text-sm">
        <span className="font-semibold">{d.field}</span>
        {c.formattingOnly && <span className="text-xs text-subtle-text"> · same words, only the marked formatting changed</span>}
      </p>
      {/* Side by side when there is room, stacked in the narrow Page Builder panel. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2">
        <Side title="Visitors see now" icon={mdiEyeOutline} segments={c.live} tone="live" empty={empty} />
        <Side title="Your latest version" icon={mdiPencilOutline} segments={c.latest} tone="latest" empty={empty} />
      </div>
    </div>
  );
}

function Card({
  status,
  label,
  title,
  subtitle,
  children,
}: {
  status: Status;
  /** Instead of the status's own words. */
  label?: string;
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-l-4 border-border-color bg-body-bg p-5 shadow-sm transition-shadow hover:shadow-md",
        STATUS_STYLE[status].edge,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-lg font-semibold break-words">{title}</h4>
          {subtitle && <p className="text-xs break-words text-subtle-text">{subtitle}</p>}
        </div>
        <StatusBadge status={status} label={label} />
      </header>
      {children}
    </article>
  );
}

/** Component changes, shown inside the page's own card: that is where they are stored. */
function ComponentChangesList({ result }: { result: PageResult }) {
  const { added, removed, changed, reordered } = result.components;
  const simple = [
    ...added.map((c) => ({ key: c.uid, icon: mdiPlus, title: readableName(c.name), what: "New on this page", text: "Visitors don't see this component yet." })),
    ...removed.map((c) => ({ key: c.uid, icon: mdiMinus, title: readableName(c.name), what: "Removed from this page", text: "Visitors still see this component." })),
    ...reordered.map((p) => ({ key: `order-${p}`, icon: mdiSwapVertical, title: "Component order", what: "Changed", text: "Visitors see the components in a different order." })),
  ];
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{plural(changed.length + simple.length, "component change")} on this page</p>
      {/* One box per component, so a change is never read as part of the one above it. */}
      <ul className="flex flex-col gap-2">
        {changed.map(({ component, differences }) => (
          <ChangeBox key={component.uid} icon={mdiPuzzleOutline} title={readableName(component.name)} what="Settings changed">
            {differences.map((d) => (
              <Difference key={d.field} d={d} label="Setting" />
            ))}
          </ChangeBox>
        ))}
        {simple.map((x) => (
          <ChangeBox key={x.key} icon={x.icon} title={x.title} what={x.what}>
            <p className="text-sm">{x.text}</p>
          </ChangeBox>
        ))}
      </ul>
    </div>
  );
}

function ChangeBox({ icon, title, what, children }: { icon: string; title: string; what: string; children: ReactNode }) {
  return (
    <li className="overflow-hidden rounded-lg border border-border-color">
      <p className="flex flex-wrap items-center gap-2 border-b border-border-color bg-subtle-bg px-3 py-2 text-sm">
        <Icon path={icon} className="size-4 shrink-0 text-subtle-text" aria-hidden />
        <span className="font-semibold">{title}</span>
        <span className="text-xs text-subtle-text">{what}</span>
      </p>
      <div className="flex flex-col gap-3 p-3">{children}</div>
    </li>
  );
}

function Differences({ item }: { item: ItemResult }) {
  const first = item.differences.slice(0, SHOWN_DIFFERENCES);
  const rest = item.differences.slice(SHOWN_DIFFERENCES);
  return (
    <>
      {first.map((d) => (
        <Difference key={d.field} d={d} />
      ))}
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-primary-fg">
            Show {rest.length} more field{rest.length === 1 ? "" : "s"}
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            {rest.map((d) => (
              <Difference key={d.field} d={d} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function PageFinding({ item, children }: { item: ItemResult; children?: ReactNode }) {
  return (
    <Card status={item.status} title={item.name} subtitle="">
      <p className="text-sm">{item.reason}</p>
      <Differences item={item} />
      {children}
      {/* The page's own path doesn't help when a design has to be published. */}
      {item.next && (
        <NextStep
          text={item.next}
          rows={item.next.startsWith("Publish the partial or page design") ? [] : [{ source: "Page", items: [item] }]}
          showNames={false}
        />
      )}
    </Card>
  );
}

/** Items with one shared problem: the field each comes from, then one explanation and one next step. */
interface GroupProps {
  group: ContentGroup;
  sitePath: string | undefined;
  sharedPages: (id: string) => number;
}

function BunchView({ bunch, group, sharedPages }: Omit<GroupProps, "sitePath"> & { bunch: Bunch }) {
  const note = (item: ItemResult) => {
    const pages = sharedPages(item.id) - 1;
    const elsewhere = [...new Set(item.uses.filter((u) => groupKey(u) !== group.key).map((u) => readableName(u.component)))];
    return [elsewhere.length > 0 && `also in ${elsewhere.join(", ")}`, pages > 0 && `also affects ${plural(pages, "other page")}`]
      .filter(Boolean)
      .join(" · ");
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{bunch.reason}</p>
      {bunch.items.map((item) => (
        <Differences key={item.id} item={item} />
      ))}
      <NextStep
        text={bunch.next}
        rows={bunch.rows}
        note={(item) => note(item) && <span className="text-xs text-subtle-text"> · {note(item)}</span>}
      />
    </div>
  );
}

/** Everything that needs attention in one component. */
function GroupCard({ group, sitePath, sharedPages }: GroupProps) {
  const { datasource, datasourceLive } = group;
  // "Not live yet" would read as if the whole component were missing.
  const partly = datasourceLive && group.status === "not-published";
  // The card already says it when everything has the same status.
  const mixed = new Set(group.bunches.map((b) => b.status)).size > 1;
  return (
    <Card
      status={partly ? "changed" : group.status}
      label={partly ? "Partly live" : undefined}
      title={group.title}
      subtitle={
        datasource && (
          <>
            Datasource: <span className="text-body-text">{locationText(datasource.path, sitePath) || datasource.name}</span>
            {datasourceLive && (
              <span className="ml-2 inline-flex items-center gap-1 font-semibold text-success-fg">
                <Icon path={mdiCheckCircle} className="size-3.5" aria-hidden />
                Live
              </span>
            )}
          </>
        )
      }>
      {group.bunches.map((bunch, i) => (
        <div key={bunch.items[0]?.id} className={cn(i > 0 && "border-t border-border-color pt-3")}>
          {mixed && (
            <div className="mb-2">
              <StatusBadge status={bunch.status} />
            </div>
          )}
          <BunchView bunch={bunch} group={group} sharedPages={sharedPages} />
        </div>
      ))}
    </Card>
  );
}

/** Everything about one page in one language. `sharedPages`: how many checked pages an item affects. */
export function PageResultView({ result, sharedPages }: { result: PageResult; sharedPages?: (itemId: string) => number }) {
  const [copied, setCopied] = useState<"yes" | "no">();
  const list = findings(result);
  const pageFinding = list.find((i) => i.isPage);
  // On a page that isn't in this language, missing content adds nothing.
  const groups = result.status === "no-version" ? [] : contentGroups(result);
  const upToDate = result.items.filter((i) => i.status === "live");
  const report = textReport(result);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied("yes");
    } catch {
      // Clipboard access can be refused inside an iframe: show the text to select instead.
      setCopied("no");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SummaryBanner summary={summarize(result)} />

      {pageFinding && (
        <section className="flex flex-col gap-2">
          <h3 className="text-md font-semibold">Page</h3>
          <PageFinding item={pageFinding}>
            {countChanges(result.components) > 0 && <ComponentChangesList result={result} />}
          </PageFinding>
        </section>
      )}
      {groups.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-md font-semibold">Content on the page</h3>
          {groups.map((group) => (
            <GroupCard key={group.key} group={group} sitePath={result.page.sitePath} sharedPages={(id) => sharedPages?.(id) ?? 1} />
          ))}
        </section>
      )}

      {result.notes.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>Not everything could be checked</AlertTitle>
          <AlertDescription>
            {result.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {upToDate.length > 0 && (
        <details className="rounded-xl border border-border-color bg-body-bg px-4 py-3">
          <summary className="cursor-pointer text-base font-semibold text-success-fg">
            Show what is already live ({upToDate.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {upToDate.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-sm odd:bg-subtle-bg">
                <span className="min-w-0 truncate">
                  {i.name} <span className="text-xs text-subtle-text">{i.isPage ? "Page" : `${i.components.map(readableName).join(", ")} · ${sourceLabel(i.uses[0])}`}</span>
                </span>
                <StatusBadge status={i.status} />
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3">
        <span className="text-xs text-subtle-text">
          Checked at {new Date(result.checkedAt).toLocaleTimeString()}. Just published? Check again when the publish has finished.
          Personalized versions aren&apos;t checked.
        </span>
        <Button size="xs" variant="outline" onClick={() => void copy()}>
          <Icon path={mdiContentCopy} aria-hidden />
          {copied === "yes" ? "Copied" : "Copy report"}
        </Button>
      </div>
      {copied === "no" && (
        <textarea
          readOnly
          aria-label="Report"
          className="h-40 w-full rounded-lg border border-border-color bg-subtle-bg p-3 text-xs"
          value={report}
        />
      )}
    </div>
  );
}
