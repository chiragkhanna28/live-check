"use client";

import { mdiArrowLeft, mdiRefresh } from "@mdi/js";
import { PageResultView } from "@/components/page-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Icon } from "@/lib/icon";
import type { Entry } from "@/lib/result-store";
import type { PageNode } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The result of the page selected in the tree, in one language. */
export function PageView({
  page,
  entry,
  language,
  languages,
  languageName,
  sharedPages,
  onLanguage,
  onCheck,
  onBack,
}: {
  page: PageNode;
  entry: Entry | undefined;
  language: string;
  languages: string[];
  languageName: (code: string) => string;
  sharedPages: (itemId: string) => number;
  onLanguage: (code: string) => void;
  onCheck: () => void;
  /** Only when there is an overview to go back to. */
  onBack?: () => void;
}) {
  const result = entry?.result;
  return (
    <div className="flex flex-col gap-4">
      {onBack && (
        <Button size="sm" variant="ghost" colorScheme="primary" onClick={onBack} className="self-start">
          <Icon path={mdiArrowLeft} aria-hidden />
          Scan overview
        </Button>
      )}
      <Card style="outline" padding="md" className="gap-4 rounded-2xl hover:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight break-words">{page.displayName || page.name}</h2>
          {(result?.page.path ?? page.path) && (
            <p className="text-xs break-words text-subtle-text">{result?.page.path ?? page.path}</p>
          )}
        </div>
        {page.hasPresentation && (
          <Button size="sm" variant="outline" onClick={onCheck} disabled={entry?.checking}>
            <Icon path={mdiRefresh} aria-hidden />
            {entry?.checking ? "Checking…" : "Check again"}
          </Button>
        )}
      </header>

      {languages.length > 1 && (
        <ToggleGroup
          type="single"
          variant="rounded"
          size="sm"
          value={language}
          onValueChange={(code) => code && onLanguage(code)}
          aria-label="Language"
          className="flex-wrap gap-1"
        >
          {languages.map((code) => (
            <ToggleGroupItem key={code} value={code} className="flex-none">
              {languageName(code)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      </Card>

      {!page.hasPresentation ? (
        <p className="text-sm text-subtle-text">This is a folder, so visitors can&apos;t open it. Select a page inside it.</p>
      ) : result ? (
        <div className={cn("lc-rise", entry.checking && "opacity-60")} aria-busy={entry.checking}>
          <PageResultView key={result.checkedAt} result={result} sharedPages={sharedPages} />
        </div>
      ) : entry?.error && !entry.checking ? (
        <Alert variant="danger">
          <AlertDescription>This page couldn&apos;t be checked: {entry.error}</AlertDescription>
        </Alert>
      ) : (
        <div className="flex flex-col gap-3" role="status" aria-label="Checking this page">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      )}
    </div>
  );
}
