"use client";

import { mdiChevronDown, mdiChevronRight, mdiFolderOutline } from "@mdi/js";
import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { useState } from "react";
import { PageStateIcon, PageStateText } from "@/components/page-state-label";
import { Spinner } from "@/components/ui/spinner";
import { Icon } from "@/lib/icon";
import type { PageState } from "@/lib/page-state";
import { cn } from "@/lib/utils";
import { type PageNode, listChildren } from "@/lib/site";

/**
 * Site page tree in the style of the SitecoreAI Pages sitemap / tree list:
 * chevron, publishing status and name per row, indentation guides, purple selection.
 * Children load on expand (xmc.sites.listPageChildren) and are shown in steps. The Marketplace SDK and
 * Blok provide no tree component, so this is built from Blok tokens and icons.
 */
/** Pages of one level shown at a time. */
export const LEVEL_STEP = 50;

export interface PageTreeProps {
  client: ClientSDK;
  contextId: string;
  siteId: string;
  language: string;
  root: PageNode;
  /** Root's first level, loaded with the root so the tree opens expanded. */
  rootChildren?: PageNode[];
  selectedId?: string;
  disabled?: boolean;
  onSelect: (page: PageNode) => void;
  /** Publishing status of a page. */
  stateFor: (pageId: string) => PageState | "checking" | undefined;
  /** Called when a level is opened, so its pages can be checked. */
  onShow: (pages: PageNode[]) => void;
}

export function PageTree(props: PageTreeProps) {
  return (
    <ul role="tree" aria-label="Site pages" className="text-sm">
      <TreeNode {...props} node={props.root} depth={0} initialChildren={props.rootChildren} />
    </ul>
  );
}

function TreeNode({
  client,
  contextId,
  siteId,
  language,
  node,
  depth,
  selectedId,
  disabled,
  onSelect,
  stateFor,
  onShow,
  initialChildren,
}: Omit<PageTreeProps, "root" | "rootChildren"> & {
  node: PageNode;
  depth: number;
  initialChildren?: PageNode[];
}) {
  const [open, setOpen] = useState(Boolean(initialChildren));
  const [children, setChildren] = useState<PageNode[] | undefined>(initialChildren);
  const [shown, setShown] = useState(LEVEL_STEP);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    if (children) return;
    setLoading(true);
    setError(undefined);
    try {
      const loaded = await listChildren(client, contextId, siteId, node.id, language);
      setChildren(loaded);
      onShow(loaded.slice(0, LEVEL_STEP));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const selected = node.id === selectedId;
  const state = node.hasPresentation ? stateFor(node.id) : undefined;
  const status = state && state !== "checking" ? state : undefined;

  return (
    <li role="treeitem" aria-expanded={node.hasChildren ? open : undefined} aria-selected={selected}>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-lg py-1.5 pr-2 transition-colors",
          selected ? "bg-primary-bg text-primary-fg" : "text-body-text hover:bg-subtle-bg",
        )}
        style={{ paddingLeft: depth * 20 + 4 }}
      >
        {node.hasChildren ? (
          <button
            type="button"
            onClick={() => void toggle()}
            aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
            className="flex size-6 shrink-0 items-center justify-center rounded text-subtle-text hover:bg-neutral-bg focus-visible:outline-2 focus-visible:outline-primary"
          >
            {loading ? (
              <Spinner className="size-3.5" />
            ) : (
              <Icon path={open ? mdiChevronDown : mdiChevronRight} className="size-4" />
            )}
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden />
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSelect(node)}
          title={status ? `${status.label}: ${status.hint}` : node.path}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5 rounded px-1 text-left focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed",
            selected && "font-semibold",
          )}
        >
          {node.hasPresentation ? (
            <PageStateIcon state={state} />
          ) : (
            <span className="flex size-7 shrink-0 items-center justify-center">
              <Icon path={mdiFolderOutline} className="size-5 text-subtle-text" aria-hidden />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate">{node.displayName || node.name}</span>
            {node.hasPresentation && <PageStateText state={state} />}
          </span>
          {status?.detail && (
            <span className="shrink-0 rounded-full bg-warning-bg px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-warning-fg">
              {status.detail}
            </span>
          )}
        </button>
      </div>
      {error && (
        <p className="py-1 text-xs text-danger-fg" style={{ paddingLeft: depth * 20 + 34 }}>
          {error}
        </p>
      )}
      {open && children && children.length > 0 && (
        <ul role="group" className="relative">
          {/* Indentation guide, like the Pages sitemap */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-0 bottom-1 w-px bg-border-color"
            style={{ left: depth * 20 + 16 }}
          />
          {children.slice(0, shown).map((child) => (
            <TreeNode
              key={child.id}
              client={client}
              contextId={contextId}
              siteId={siteId}
              language={language}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              disabled={disabled}
              onSelect={onSelect}
              stateFor={stateFor}
              onShow={onShow}
            />
          ))}
          {children.length > shown && (
            <li role="none" style={{ paddingLeft: (depth + 1) * 20 + 34 }}>
              <button
                type="button"
                className="py-1 text-xs text-primary-fg underline"
                onClick={() => {
                  onShow(children.slice(shown, shown + LEVEL_STEP));
                  setShown(shown + LEVEL_STEP);
                }}
              >
                Show more ({children.length - shown})
              </button>
            </li>
          )}
        </ul>
      )}
      {open && children && children.length === 0 && (
        <p className="py-1 text-xs text-subtle-text" style={{ paddingLeft: depth * 20 + 34 }}>
          No child pages
        </p>
      )}
    </li>
  );
}
