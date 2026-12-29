import type { App, Issued } from "../control-api/responses.ts";
import { controlErrors } from "../../../../../../packages/contracts/control-error.ts";
import type { FailureFormatter } from "./output.ts";
import {
  badge,
  createUi,
  type Terminal,
} from "../../../shared/infra/cli/ui.ts";

const statuses = {
  ready: badge("Ready", true),
  registered: badge("Registered", false),
};

const domainStatuses = {
  pending: badge("Pending", false),
  verified: badge("Verified", false),
  active: badge("Active", true),
};

function revisionLabel(app: App) {
  return app.status === "ready" ? String(app.revision) : "—";
}

export function formatAppList(apps: App[], terminal: Terminal): string {
  const ui = createUi(terminal);

  if (!apps.length) {
    return ui.page(
      ui.empty(
        "No applications yet.",
        "Deploy your first application",
        "ruli deploy demo --create",
      ),
    );
  }

  const ready = apps.filter((app) => app.status === "ready").length;

  return ui.table({
    title: "Applications",
    rows: apps,
    columns: [
      { title: "NAME", value: (app) => app.name, style: ui.bold },
      {
        title: "STATUS",
        value: (app) => statuses[app.status].text,
        minWidth: statuses.registered.text.length,
        style: (_text, app) => ui.renderBadge(statuses[app.status]),
      },
      { title: "REVISION", value: revisionLabel, align: "right" },
      {
        title: "DOMAIN",
        value: (app) => domainStatuses[app.domain.state].text,
        minWidth: domainStatuses.verified.text.length,
        style: (_text, app) => ui.renderBadge(domainStatuses[app.domain.state]),
      },
      { title: "URL", value: (app) => app.url, style: ui.link },
    ],
    compact: (app) =>
      ui.compactRow(
        app.name,
        app.url,
        statuses[app.status],
        "rev " + revisionLabel(app),
        "Domain " + domainStatuses[app.domain.state].text,
      ),
    footer: `${ready} ready · ${apps.length - ready} registered`,
  });
}

export function formatAppStatus(app: App, terminal: Terminal): string {
  const ui = createUi(terminal);

  return ui.page(
    ui.header(app.name, app.url, statuses[app.status]),
    app.activeReleaseId !== null
      ? ui.section("Deployment", {
        Revision: app.revision,
        Release: app.activeReleaseId,
      })
      : ui.empty(
        "No releases yet.",
        "Deploy your first release",
        "ruli deploy " + app.name,
      ),
    ui.section("Application", {
      ID: app.id,
      Domain: domainStatuses[app.domain.state].text,
      Created: ui.timestamp(new Date(app.createdAt)),
      "Token gen.": app.tokenGeneration,
    }),
  );
}

function tokenCard(
  { application: info, token }: Issued,
  terminal: Terminal,
  title: string,
  notice: string,
) {
  const ui = createUi(terminal);

  return ui.page(
    ui.header(info.name, info.url, statuses[info.status]),
    ui.success(
      title,
      "Generation " + info.tokenGeneration,
      notice,
    ),
    ui.secret(token, "Save this token now. It will not be shown again."),
  );
}

export function formatTokenCreated(data: Issued, terminal: Terminal): string {
  return tokenCard(data, terminal, "Deploy token created", "");
}

export function formatTokenRotated(data: Issued, terminal: Terminal): string {
  return tokenCard(
    data,
    terminal,
    "Deploy token rotated",
    "The previous token has been revoked.",
  );
}

export function appFailure(name?: string): FailureFormatter {
  return (error, status, terminal) => {
    const ui = createUi(terminal);
    const { code } = error;
    const failure = status === 401
      ? controlErrors.unauthorized
      : Object.values(controlErrors).find((item) => item.code === code);
    const message = failure?.message ?? "Request failed (HTTP " + status + ").";
    if (failure?.code === "PUBLICATION_UNAVAILABLE") {
      const app = error.application;
      const appName = name ?? app?.name;
      const hint = appName ? "ruli app status " + appName : undefined;
      const heading = app
        ? ui.header(app.name, app.url, statuses[app.status])
        : "";

      return ui.failure(message, failure.code, hint, heading);
    }

    let hint: string | undefined;

    if (status === 401) {
      hint = "ruli auth login";
    } else if (name) {
      switch (failure?.code) {
        case "TOKEN_EXISTS":
          hint = "ruli app token rotate " + name;
          break;
        case "TOKEN_MISSING":
          hint = "ruli app token create " + name;
          break;
        case "TOKEN_GENERATION_CONFLICT":
        case "TOKEN_ALREADY_CREATED":
        case "TOKEN_ALREADY_ROTATED":
          hint = "ruli app status " + name;
          break;
      }
    }

    const info = [failure?.code, error.detail].filter(Boolean).join("\n    ");

    return ui.failure(message, info, hint);
  };
}
