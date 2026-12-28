import type { InstallationView } from "../../../../../../packages/contracts/installation.ts";
import { controlErrors } from "../../../../../../packages/contracts/control-error.ts";
import { createUi, type Terminal } from "../../../shared/infra/cli/ui.ts";
import type { FailureFormatter } from "./output.ts";

export function installationSummaryLines(view: InstallationView): string {
  const row = (label: string, value: string) => "  " + label.padEnd(24) + value;
  return [
    row("Control origin (admin)", view.controlOrigin),
    row("Applications domain", view.applicationsDomain),
    row("Example app URL", view.exampleApplicationUrl),
    row("DNS / TLS", view.dnsStatus + " / " + view.tlsStatus),
  ].join("\n");
}

export function isolationExplanationLines(view: InstallationView): string {
  return [
    "  Domain setup",
    "  One registered domain (" + view.applicationsDomain + ") is the standard",
    "  configuration for trusted applications; Regulik manages sessions and access.",
    "  For additional browser isolation of the admin panel from applications,",
    "  use a separate registered domain, such as example-apps.net (recommended",
    "  when running applications from different authors).",
    "",
    "  To change the admin origin or applications domain, run:",
    "    $ ruli domain origin admin.example.com",
    "    $ ruli domain apps example-apps.net",
  ].join("\n");
}

export function formatDomainStatus(
  view: InstallationView,
  terminal: Terminal,
): string {
  const ui = createUi(terminal);

  return ui.page(
    ui.header("Domains", view.controlOrigin, {
      label: "Configured",
      active: true,
      marker: "●",
      text: "● Configured",
    }),
    installationSummaryLines(view),
  );
}

export function formatDomainOriginUpdated(
  view: InstallationView,
  terminal: Terminal,
  previousOrigin: string,
): string {
  const ui = createUi(terminal);

  if (view.controlOrigin === previousOrigin) {
    return ui.page(
      ui.success("Admin origin unchanged"),
      installationSummaryLines(view),
    );
  }

  return ui.page(
    ui.success("Admin origin updated"),
    installationSummaryLines(view),
    "  Existing sessions were revoked. Make sure DNS and the reverse proxy\n" +
      "  serve this origin, then sign in again from a profile pointing to it:\n" +
      "    $ ruli auth login",
  );
}

export function domainFailure(field: "origin" | "apps"): FailureFormatter {
  return (error, status, terminal) => {
    const ui = createUi(terminal);
    const { code } = error;
    const failure = status === 401
      ? controlErrors.unauthorized
      : Object.values(controlErrors).find((item) => item.code === code);
    const message = failure?.message ?? "Request failed (HTTP " + status + ").";
    const hint = status === 401
      ? "ruli auth login"
      : failure?.code === "INSTALLATION_REVISION_CONFLICT"
      ? "ruli domain " + field
      : undefined;

    return ui.failure(message, failure?.code, hint);
  };
}

export function formatDomainAppsUpdated(
  view: InstallationView,
  terminal: Terminal,
): string {
  const ui = createUi(terminal);

  return ui.page(
    ui.success("Applications domain updated"),
    installationSummaryLines(view),
    "  Existing application addresses are unchanged. Choosing a zone creates\n" +
      "  no DNS records or TLS certificates.",
  );
}
