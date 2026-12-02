"use client";

import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MarketplaceProvider } from "./marketplace";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <MarketplaceProvider>
      <TooltipProvider>{children}</TooltipProvider>
    </MarketplaceProvider>
  );
}
