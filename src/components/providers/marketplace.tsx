"use client";

import { type ApplicationContext, ClientSDK } from "@sitecore-marketplace-sdk/client";
import { XMC } from "@sitecore-marketplace-sdk/xmc";
import { type ReactNode, createContext, useContext, useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";

/**
 * Connects to the Sitecore host once per iframe and exposes the client and
 * application context. Based on Sitecore's Blok Marketplace quickstart
 * (registries/marketplace/next, provider "marketplace-w-xmc").
 */
const ClientContext = createContext<ClientSDK | null>(null);
const AppContext = createContext<ApplicationContext | null>(null);

let clientPromise: Promise<ClientSDK> | undefined;

function connect() {
  clientPromise ??= ClientSDK.init({ target: window.parent, modules: [XMC] });
  return clientPromise;
}

export function MarketplaceProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<ClientSDK | null>(null);
  const [appContext, setAppContext] = useState<ApplicationContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (process.env.NODE_ENV === "development" && new URLSearchParams(window.location.search).has("mock")) {
          const mock = await import("@/lib/dev-mock");
          if (cancelled) return;
          setClient(mock.mockClient);
          setAppContext(mock.mockContext);
          return;
        }
        if (window.parent === window) throw new Error("not-embedded");
        const sdk = await connect();
        const res = await sdk.query("application.context");
        if (cancelled) return;
        if (!res?.data) throw new Error("no-context");
        setClient(sdk);
        setAppContext(res.data);
      } catch {
        if (!cancelled) setError("This app only runs inside SitecoreAI. Open it from Page Builder or the Apps menu.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="p-4">
        <Alert variant="danger">
          <AlertTitle>Can&apos;t connect to SitecoreAI</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!client || !appContext) {
    return (
      <div className="flex items-center gap-2 p-4 text-sm text-subtle-text">
        <Spinner /> Connecting to SitecoreAI…
      </div>
    );
  }

  return (
    <ClientContext.Provider value={client}>
      <AppContext.Provider value={appContext}>{children}</AppContext.Provider>
    </ClientContext.Provider>
  );
}

export function useMarketplaceClient(): ClientSDK {
  const value = useContext(ClientContext);
  if (!value) throw new Error("useMarketplaceClient must be used inside MarketplaceProvider");
  return value;
}

export function useAppContext(): ApplicationContext {
  const value = useContext(AppContext);
  if (!value) throw new Error("useAppContext must be used inside MarketplaceProvider");
  return value;
}

/**
 * Live and preview Context IDs of the environment. Experience Edge needs the
 * matching one for each endpoint: with the live ID, the preview endpoint
 * returned nothing (confirmed 2026-11-13), so there is no fallback between them.
 */
export function useContextIds(): { live?: string; preview?: string } {
  const context = resourceAccessOf(useAppContext())[0]?.context;
  return { live: context?.live || undefined, preview: context?.preview || undefined };
}

/** `resourceAccess`, or the deprecated `resources` that older hosts still send. */
export function resourceAccessOf(app: ApplicationContext) {
  return app.resourceAccess?.length ? app.resourceAccess : (app.resources ?? []);
}

/** Non-sensitive summary of what the host sent, for troubleshooting messages. */
export function useContextDiagnostics(): string {
  const app = useAppContext();
  const first = resourceAccessOf(app)[0]?.context;
  return [
    `resourceAccess: ${app.resourceAccess?.length ?? "missing"}`,
    `resources: ${app.resources?.length ?? "missing"}`,
    `live ID: ${Boolean(first?.live)}, preview ID: ${Boolean(first?.preview)}`,
    `extension points: ${app.extensionPoints?.length ?? 0}`,
  ].join(" · ");
}
