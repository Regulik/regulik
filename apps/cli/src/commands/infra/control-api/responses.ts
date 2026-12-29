import * as v from "valibot";
import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import {
  type DeploymentResult,
  deploymentResult,
} from "../../../../../../packages/contracts/deployment.ts";
import { controlErrors } from "../../../../../../packages/contracts/control-error.ts";
import { httpStatus } from "../../../../../../packages/contracts/http-status.ts";
import {
  application,
  tokenIssued,
} from "../../../../../../packages/contracts/token-issued.ts";
import {
  signedIn,
  signedOut,
} from "../../../../../../packages/contracts/session.ts";
import { installationView } from "../../../../../../packages/contracts/installation.ts";
import { tokenGeneration } from "../../../../../../packages/contracts/application.ts";

export type App = v.InferOutput<typeof application>;
export type Issued = v.InferOutput<typeof tokenIssued>;
export type Login = v.InferOutput<typeof signedIn>;

function matchesHostname(app: App) {
  return app.url === "https://" + app.domain.hostname;
}

const appView = v.pipe(application, v.check(matchesHostname));
const appList = v.array(appView);
const issued = v.pipe(
  tokenIssued,
  v.check((data) => matchesHostname(data.application)),
);

export function readList(data: unknown): App[] {
  const result = v.safeParse(appList, data);
  if (!result.success) throw new Error("Invalid application list");
  return result.output;
}

export function readStatus(data: unknown): App {
  const result = v.safeParse(appView, data);
  if (!result.success) {
    if (!v.is(v.object({ tokenGeneration }), data)) {
      throw new Error(
        "Invalid application status. Control must support token generations. Update the server before rotating.",
      );
    }
    throw new Error("Invalid application status");
  }
  return result.output;
}

export function readToken(data: unknown): Issued {
  const result = v.safeParse(issued, data);
  if (!result.success) throw new Error("Incomplete token response");
  return result.output;
}

export function readInstallation(
  data: unknown,
): v.InferOutput<typeof installationView> {
  if (!v.is(installationView, data)) {
    throw new Error("Invalid installation response");
  }
  return data;
}

export function readLogin(data: unknown, response: Response): Login {
  if (response.status !== 200 || !v.is(signedIn, data)) {
    throw new Error("Login failed");
  }
  return data;
}

export function readLogout(
  data: unknown,
  response: Response,
): v.InferOutput<typeof signedOut> {
  if (response.status !== 200 || !v.is(signedOut, data)) {
    throw new Error("Remote logout failed");
  }
  return data;
}

export function readDeployment(
  data: unknown,
  response: Response,
): DeploymentResult {
  const result = v.safeParse(deploymentResult, data);
  const expected = result.success && result.output.status === "applied"
    ? [200, 201]
    : [202];

  if (!result.success || !expected.includes(response.status)) {
    throw new Error(
      `Unexpected deployment response (HTTP ${response.status}).`,
    );
  }
  return result.output;
}

export interface Failure {
  code?: string;
  message?: string;
  statusCode?: keyof typeof httpStatus;
  detail?: string;
}

// Only these errors carry a diagnostic reason.
const detailedCodes = new Set<string>([
  controlErrors.bundle_rejected.code,
  controlErrors.health_check_failed.code,
  controlErrors.health_check_timeout.code,
  controlErrors.validation_unavailable.code,
]);

export function readFailure(error: unknown, status: number): Failure {
  if (!error || typeof error !== "object" || !("code" in error)) return {};

  const definition = Object.values(controlErrors).find((item) =>
    item.code === error.code && httpStatus[item.statusCode] === status
  );
  if (!definition) return {};

  // Keep code-only replies usable without forwarding arbitrary server fields.
  const { code, message, statusCode } = definition;
  const failure: Failure =
    "statusCode" in error && error.statusCode === statusCode
      ? { code, message, statusCode }
      : { code };

  const detail = "detail" in error && typeof error.detail === "string"
    ? toFailureDetail(error.detail)
    : undefined;
  if (detailedCodes.has(code) && detail) return { ...failure, detail };

  return failure;
}
