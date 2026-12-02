"use client";

import { useContextDiagnostics } from "@/components/providers/marketplace";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** Shown when the installation has no live or preview Context ID; LiveCheck needs both. */
export function AccessNotice() {
  const diagnostics = useContextDiagnostics();
  return (
    <Alert variant="warning">
      <AlertDescription>
        <p>
          The app has no access to this SitecoreAI environment. In App Studio, check that API access to SitecoreAI is
          enabled, then update the installation (My apps → More actions → Update installation options) and select this
          environment.
        </p>
        <p className="mt-2 text-xs text-subtle-text">{diagnostics}</p>
      </AlertDescription>
    </Alert>
  );
}
