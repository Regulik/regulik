import type { HostResult } from "../../../hosts/service/profile.ts";
import { isOrigin } from "../../../shared/domain/origin.ts";
import {
  badge,
  createUi,
  type Terminal,
} from "../../../shared/infra/cli/ui.ts";
import type { Output } from "./output.ts";

const active = badge("Active", true);
const saved = badge("Saved", false);
const addExample = "ruli host add pilot --url https://deploy.example.com";

type HostList = Extract<HostResult, { kind: "list" }>["output"];

export function formatHostList(hosts: HostList, terminal: Terminal): string {
  const ui = createUi(terminal);

  if (!hosts.length) {
    return ui.page(
      ui.empty("No hosts yet.", "Add your first host", addExample),
    );
  }

  if (hosts.some((host) => !isOrigin(host.url))) {
    throw new Error("Invalid host URL in hosts.json");
  }

  const rows = hosts.map((host) => ({
    ...host,
    status: host.active ? active : saved,
  }));

  const hint = "Switch with ruli host use <name>";

  return ui.table({
    title: "Hosts",
    rows,
    columns: [
      { title: "NAME", value: (host) => host.name, style: ui.bold },
      {
        title: "STATUS",
        value: (host) => host.status.text,
        style: (_text, host) => ui.renderBadge(host.status),
      },
      { title: "URL", value: (host) => host.url, style: ui.link },
    ],
    compact: (host) => ui.compactRow(host.name, host.url, host.status),
    footer: hosts.length > 1 && terminal.columns >= hint.length + 2 ? hint : "",
  });
}

export function reportHostResult(output: Output, result: HostResult): void {
  if (result.kind === "error") {
    const example =
      result.error === "unknown_host" || result.error === "duplicate_host"
        ? "ruli host list"
        : addExample;
    return output.fail(result.message, example);
  }

  if (result.kind === "list") {
    return output.print(result.output, formatHostList);
  }

  output.print(result.output, (host, terminal) => {
    const ui = createUi(terminal);
    const changed = result.kind === "save";
    const title = result.action === "add"
      ? (changed ? "Host added" : "Host already saved")
      : (changed ? "Host selected" : "Host already active");

    return ui.page(
      ui.header(host.name, host.url, result.active ? active : saved),
      ui.success(title),
      result.active ? "" : ui.command("ruli host use " + host.name),
    );
  });
}
