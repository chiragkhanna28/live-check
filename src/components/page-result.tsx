"use client";

import { mdiArrowRightThin, mdiContentCopy, mdiEyeOutline, mdiMinus, mdiPencilOutline, mdiPlus, mdiPuzzleOutline, mdiSwapVertical } from "@mdi/js";
import { type ReactNode, useState } from "react";
import { STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ItemResult, PageResult } from "@/lib/check-page";
import type { FieldDifference } from "@/lib/compare";
import { countChanges } from "@/lib/components";
import { type Segment, compareText } from "@/lib/display";
import { type Bunch, type ContentGroup, contentGroups, groupKey, sourceLabel } from "@/lib/groups";
import { Icon } from "@/lib/icon";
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
    <div className={cn("flex items-start gap-3 rounded-xl p-4", style.tint)} role="status">
      <Icon path={style.icon} className={cn("mt-0.5 size-7 shrink-0", style.text)} aria-hidden />
      <div className="min-w-0">
        <p className={cn("text-lg font-semibold", style.text)}>{summary.headline}</p>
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

function NextStep({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-primary-bg px-3 py-2.5 text-sm text-primary-fg">
      <Icon path={mdiArrowRightThin} className="size-5 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">Next step:</span> {children}
      </span>
    </p>
  );
}

function Card({ status, title, subtitle, children }: { status: Status; title: string; subtitle: string; children: ReactNode }) {
  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-l-4 border-border-color bg-body-bg p-4 shadow-xs",
        STATUS_STYLE[status].edge,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-md font-semibold break-words">{title}</h4>
          {subtitle && <p className="text-xs text-subtle-text">{subtitle}</p>}
        </div>
        <StatusBadge status={status} />
      </header>
      {children}
    </article>
  );
}

/** Component changes, shown inside the page's own card: that is where they are stored. */
function ComponentChangesList({ result }: { result: PageResult }) {
  const { added, removed, changed, reordered } = result.components;
  const simple = [
    ...added.map((c) => ({ key: c.uid, icon: mdiPlus, title: readableName(c.name), text: "added in Sitecore, visitors don't see it yet" })),
    ...removed.map((c) => ({ key: c.uid, icon: mdiMinus, title: readableName(c.name), text: "removed in Sitecore, visitors still see it" })),
    ...reordered.map((p) => ({ key: `order-${p}`, icon: mdiSwapVertical, title: "Order", text: "components are in a different order on live" })),
  ];
  return (
    <div className="flex flex-col gap-3">
      {changed.map(({ component, differences }) => (
        <div key={component.uid} className="flex flex-col gap-2">
          <p className="flex flex-wrap items-center gap-1.5 text-sm">
            <Icon path={mdiPuzzleOutline} className="size-4 shrink-0 text-subtle-text" aria-hidden />
            <span className="font-semibold">{readableName(component.name)}</span> component
          </p>
          {differences.map((d) => (
            <Difference key={d.field} d={d} label="Setting" />
          ))}
        </div>
      ))}
      {simple.map((s) => (
        <p key={s.key} className="flex items-center gap-1.5 text-sm">
          <Icon path={s.icon} className="size-4 shrink-0 text-subtle-text" aria-hidden />
          <span>
            <span className="font-semibold">{s.title}</span>: {s.text}
          </span>
        </p>
      ))}
    </div>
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

function TechnicalDetails({ items }: { items: ItemResult[] }) {
  return (
    <details>
      <summary className="cursor-pointer text-xs text-subtle-text">Technical details</summary>
      {items.map((i) => (
        <div key={i.id} className="mt-1 text-xs break-all text-subtle-text">
          <p>{i.path || i.name}</p>
          <p>ID: {i.id}</p>
        </div>
      ))}
    </details>
  );
}

function PageFinding({ item, children }: { item: ItemResult; children?: ReactNode }) {
  return (
    <Card status={item.status} title={item.name} subtitle="">
      <p className="text-sm">{item.reason}</p>
      <Differences item={item} />
      {children}
      {item.next && <NextStep>{item.next}</NextStep>}
      <TechnicalDetails items={[item]} />
    </Card>
  );
}

/** Items with one shared problem: the field each comes from, then one explanation and one next step. */
function BunchView({ bunch, group, sharedPages }: { bunch: Bunch; group: ContentGroup; sharedPages: (id: string) => number }) {
  const note = (item: ItemResult) => {
    const pages = sharedPages(item.id) - 1;
    const elsewhere = [...new Set(item.uses.filter((u) => groupKey(u) !== group.key).map((u) => readableName(u.component)))];
    return [elsewhere.length > 0 && `also in ${elsewhere.join(", ")}`, pages > 0 && `also affects ${plural(pages, "other page")}`]
      .filter(Boolean)
      .join(" · ");
  };
  return (
    <div className="flex flex-col gap-3">
      <dl className="overflow-hidden rounded-lg border border-border-color">
        {bunch.rows.map((row) => (
          <div key={row.source} className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border-color px-3 py-2 text-sm last:border-b-0">
            <dt className="w-36 shrink-0 text-subtle-text">{row.source}</dt>
            <dd className="flex min-w-32 flex-1 flex-col gap-1">
              {row.items.map((item) => (
                <span key={item.id} className="break-words">
                  <span className="font-semibold">{item.name}</span>
                  {note(item) && <span className="text-xs text-subtle-text"> · {note(item)}</span>}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">{bunch.reason}</p>
      {bunch.items.map((item) => (
        <Differences key={item.id} item={item} />
      ))}
      {bunch.next && <NextStep>{bunch.next}</NextStep>}
    </div>
  );
}

/** Everything that needs attention in one component. */
function GroupCard({ group, sharedPages }: { group: ContentGroup; sharedPages: (id: string) => number }) {
  // The main content is a row of its own when it needs attention too.
  const listed = group.bunches.some((x) => x.rows.some((row) => row.items.some((i) => i.uses[0]?.isDatasource)));
  return (
    <Card status={group.status} title={group.title} subtitle={group.content && !listed ? `Shows: ${group.content}` : ""}>
      {group.bunches.map((bunch, i) => (
        <div key={bunch.items[0]?.id} className={cn(i > 0 && "border-t border-border-color pt-3")}>
          {group.bunches.length > 1 && (
            <div className="mb-2">
              <StatusBadge status={bunch.status} />
            </div>
          )}
          <BunchView bunch={bunch} group={group} sharedPages={sharedPages} />
        </div>
      ))}
      <TechnicalDetails items={group.bunches.flatMap((b) => b.items)} />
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
          <h3 className="text-sm font-semibold text-subtle-text">Page</h3>
          <PageFinding item={pageFinding}>
            {countChanges(result.components) > 0 && <ComponentChangesList result={result} />}
          </PageFinding>
        </section>
      )}
      {groups.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-subtle-text">Content on the page</h3>
          {groups.map((group) => (
            <GroupCard key={group.key} group={group} sharedPages={(id) => sharedPages?.(id) ?? 1} />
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
        <details>
          <summary className="cursor-pointer text-sm text-subtle-text">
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
          Checked at {new Date(result.checkedAt).toLocaleTimeString()}. Just published? Wait 90 seconds and check again.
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
          className="h-40 w-full rounded border border-border-color p-2 text-xs"
          value={report}
        />
      )}
    </div>
  );
}
