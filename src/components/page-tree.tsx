"use client";

import { mdiChevronDown, mdiChevronRight, mdiFileDocumentOutline, mdiFolderOutline, mdiHomeOutline } from "@mdi/js";
import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Icon } from "@/lib/icon";
import { cn } from "@/lib/utils";
import { type PageNode, listChildren } from "@/lib/site";

/**
 * Site page tree in the style of the SitecoreAI Pages sitemap / tree list:
 * chevron, item icon and name per row, indentation guides, purple selection.
 * Children load on expand (xmc.sites.listPageChildren). The Marketplace SDK and
 * Blok provide no tree component, so this is built from Blok tokens and icons.
 */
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
}

export function PageTree(props: PageTreeProps) {
  return (
    <ul role="tree" aria-label="Site pages" className="text-sm">
      <TreeNode {...props} node={props.root} depth={0} isRoot initialChildren={props.rootChildren} />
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
  isRoot = false,
  selectedId,
  disabled,
  onSelect,
  initialChildren,
}: Omit<PageTreeProps, "root" | "rootChildren"> & {
  node: PageNode;
  depth: number;
  isRoot?: boolean;
  initialChildren?: PageNode[];
}) {
  const [open, setOpen] = useState(Boolean(initialChildren));
  const [children, setChildren] = useState<PageNode[] | undefined>(initialChildren);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    if (children) return;
    setLoading(true);
    setError(undefined);
    try {
      setChildren(await listChildren(client, contextId, siteId, node.id, language));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const selected = node.id === selectedId;
  const icon = isRoot ? mdiHomeOutline : node.hasPresentation ? mdiFileDocumentOutline : mdiFolderOutline;

  return (
    <li role="treeitem" aria-expanded={node.hasChildren ? open : undefined} aria-selected={selected}>
      <div
        className={cn(
          "group flex h-8 items-center gap-1 rounded-md pr-2 transition-colors",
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
          title={node.path}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded px-1 text-left focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed",
            selected && "font-semibold",
          )}
        >
          <Icon
            path={icon}
            className={cn("size-4 shrink-0", selected ? "text-primary-fg" : "text-subtle-text")}
          />
          <span className="truncate">{node.displayName || node.name}</span>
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
          {children.map((child) => (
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
            />
          ))}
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
