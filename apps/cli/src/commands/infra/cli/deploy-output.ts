import type { BundleFailure } from "../../../deployments/service/bundle.ts";
import type { DeploymentResult } from "../../../../../../packages/contracts/deployment.ts";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { maxBundleBytes } from "../../../../../../packages/contracts/bundle.ts";
import { createUi, type Terminal } from "../../../shared/infra/cli/ui.ts";
import { appFailure } from "./app-output.ts";
import type { GlobalOptions } from "./context.ts";
import type { Failure } from "../control-api/responses.ts";
import type { Output } from "./output.ts";

const bundleErrors = {
  missing_root: "Cannot locate the Git root. Specify a worker file.",
  not_found: "Worker file not found. Build it or specify a different path.",
  not_file: "Expected a regular worker file.",
  unreadable: "Cannot read the worker file. Check the path and permissions.",
  empty: "Worker file is empty. Build the worker before deploying.",
  too_large: "Worker file exceeds the limit of " + maxBundleBytes + " bytes.",
} satisfies Record<BundleFailure["error"], string>;

export function reportBundleFailure(
  output: Output,
  failure: BundleFailure,
  options: GlobalOptions & { create?: boolean | undefined },
  name?: string,
): void {
  const path = "path" in failure
    ? failure.path.replace(/\p{Cc}/gu, "?")
    : undefined;
  const args = ["ruli", "deploy"];
  if (name) args.push(name);
  args.push("./path/to/worker.js");
  if (options.create) args.push("--create");

  output.fail(bundleErrors[failure.error], args.join(" "), path);
}

const fallback = appFailure();

export function tokenDeployFailure(
  error: Failure,
  status: number,
  terminal: Terminal,
): string {
  if (status === 401) {
    return createUi(terminal).failure(
      "Check TINY_CLOUD_DEPLOY_TOKEN and TINY_CLOUD_URL.",
      "UNAUTHORIZED",
    );
  }

  return fallback(error, status, terminal);
}

export function formatDeployment(
  deployment: DeploymentResult,
  terminal: Terminal,
): string {
  const ui = createUi(terminal);
  const detail = deployment.detail && toFailureDetail(deployment.detail);

  return ui.page(
    "  " + ui.bold(deployment.application) + "\n    " + ui.link(deployment.url),
    deployment.status === "applied"
      ? ui.success("Applied")
      : ui.warning("Published, awaiting confirmation. Not yet a success.") +
        (detail ? "\n    " + detail : ""),
    ui.section("Deployment", {
      Revision: deployment.revision,
      Release: deployment.releaseId,
    }),
  );
}
