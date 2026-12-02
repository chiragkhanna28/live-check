"use client";

import { mdiArrowRightThin, mdiCheck, mdiChevronDown, mdiContentCopy } from "@mdi/js";
import { Fragment, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ItemResult } from "@/lib/check-page";
import type { Row } from "@/lib/groups";
import { Icon } from "@/lib/icon";
import { cn } from "@/lib/utils";

/** The Clipboard API can be refused inside an iframe, so the older copy command is the fallback. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

/** A path that wraps after a slash, not inside a name. */
function Path({ path }: { path: string }) {
  return path.split("/").map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (
        <>
          /<wbr />
        </>
      )}
      {part}
    </Fragment>
  ));
}

function CopyButton({ text, label, children }: { text: string; label: string; children?: string }) {
  const [copied, setCopied] = useState<"yes" | "no">();
  async function copy() {
    setCopied((await copyText(text)) ? "yes" : "no");
  }
  const state = copied === "yes" ? "Copied" : copied === "no" ? "Select the path to copy it" : undefined;
  return (
    <Button size="xs" variant="ghost" onClick={() => void copy()} aria-label={state ?? label} title={state ?? label} className="shrink-0">
      <Icon path={copied === "yes" ? mdiCheck : mdiContentCopy} aria-hidden />
      {state ?? children}
    </Button>
  );
}

/**
 * What to do, and the items it is about. Selecting the step shows the Sitecore
 * path of each item, to find it in Content Editor.
 */
export function NextStep({
  text,
  rows,
  showNames = true,
  note,
}: {
  /** Empty: nothing to do, the items are only listed. */
  text: string;
  rows: Row[];
  /** List the items while the paths are closed too. */
  showNames?: boolean;
  note?: (item: ItemResult) => ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  const listId = useId();
  const items = rows.flatMap((row) => row.items);
  const paths = items.map((i) => i.path).filter(Boolean);
  const open = paths.length > 0 && (opened || !text);
  const pathWord = paths.length === 1 ? "path" : "paths";

  const step = (
    <>
      <Icon path={mdiArrowRightThin} className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">Next step:</span> {text}
      </span>
    </>
  );
  const strip = "flex w-full items-center gap-2 bg-primary-bg px-3 py-2.5 text-left text-sm text-primary-fg";

  return (
    <div className="overflow-hidden rounded-xl border border-border-color">
      {text &&
        (paths.length === 0 ? (
          <p className={strip}>{step}</p>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpened(!opened)}
            className={cn(strip, "cursor-pointer hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary")}
          >
            {step}
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold whitespace-nowrap">
              {open ? "Hide" : "Show"} {pathWord}
              <Icon path={mdiChevronDown} className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
            </span>
          </button>
        ))}
      <div id={listId}>
        {(showNames || open) && (
          <dl>
            {rows.map((row) => (
              <div
                key={row.source}
                className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border-color px-3 py-2.5 text-sm first:border-t-0"
              >
                <dt className="w-32 shrink-0 text-subtle-text">{row.source}</dt>
                <dd className="flex min-w-40 flex-1 flex-col gap-2">
                  {row.items.map((item) => (
                    <div key={item.id} className="break-words">
                      <span className="font-semibold">{item.name}</span>
                      {note?.(item)}
                      {open && item.path && (
                        <span className="flex items-center justify-between gap-2">
                          <span className="min-w-0 text-xs break-words text-subtle-text select-all">
                            <Path path={item.path} />
                          </span>
                          <CopyButton text={item.path} label={`Copy path of ${item.name}`} />
                        </span>
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {open && paths.length > 1 && (
          <div className="flex justify-end border-t border-border-color px-3 py-1.5">
            <CopyButton text={paths.join("\n")} label="Copy all paths">
              Copy all paths
            </CopyButton>
          </div>
        )}
      </div>
    </div>
  );
}
