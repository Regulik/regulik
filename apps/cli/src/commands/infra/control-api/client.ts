import {
  readDeployment,
  readInstallation,
  readList,
  readLogin,
  readLogout,
  readStatus,
  readToken,
} from "./responses.ts";
// @ts-types="../../../../../../packages/api/generated/control/index.d.ts"
import * as sdk from "../../../../../../packages/api/generated/control/index.js";
import {
  type ApplicationName,
  initialTokenGeneration,
  type OperationKey,
  type TokenGeneration,
} from "../../../../../../packages/contracts/application.ts";
import {
  request,
  requestWithRetry,
  requestWithRetryResult,
} from "./request.ts";

function tokenDecoder(name: ApplicationName, previous: TokenGeneration) {
  return (data: unknown) => {
    const issued = readToken(data);
    const { application } = issued;

    if (
      application.name !== name || application.tokenGeneration !== previous + 1
    ) {
      throw new Error("Token response does not match the request");
    }

    return issued;
  };
}

function registration(create: boolean) {
  return create ? { create: true } : {};
}

function controlClient(baseUrl: string, headers: Record<string, string> = {}) {
  const options = { baseUrl, headers, redirect: "error" } as const;

  return {
    login: (email: string, password: string) =>
      request((signal) =>
        sdk.sessionsSignIn({
          ...options,
          signal,
          body: { email, password },
          headers: { Origin: baseUrl },
        }), readLogin),

    logout: async () => {
      const reply = await requestWithRetry((signal) =>
        sdk.sessionsSignOut({ ...options, signal })
      );
      if (!reply.ok) return reply;

      return { ...reply, data: readLogout(reply.data, reply.response) };
    },

    installation: () =>
      request(
        (signal) => sdk.installationGetInstallation({ ...options, signal }),
        readInstallation,
      ),

    updateInstallation: (input: {
      controlOrigin?: string;
      applicationsDomain?: string;
      revision: number;
    }) =>
      request((signal) =>
        sdk.installationUpdateInstallation({
          ...options,
          signal,
          body: input,
          headers: { ...headers, Origin: baseUrl },
        }), readInstallation),

    list: () =>
      request(
        (signal) => sdk.applicationsListApplications({ ...options, signal }),
        readList,
      ),

    status: (name: ApplicationName) =>
      request((signal) =>
        sdk.applicationsGetApplication({
          ...options,
          signal,
          path: { name },
        }), readStatus),

    createToken: (name: ApplicationName, create: boolean, key: OperationKey) =>
      requestWithRetryResult((signal) =>
        sdk.tokensCreateToken({
          ...options,
          signal,
          path: { name },
          query: registration(create),
          headers: { ...headers, "Idempotency-Key": key },
        }), tokenDecoder(name, initialTokenGeneration)),

    rotateToken: (
      name: ApplicationName,
      generation: TokenGeneration,
      key: OperationKey,
    ) =>
      requestWithRetryResult((signal) =>
        sdk.tokensRotateToken({
          ...options,
          signal,
          path: { name },
          headers: {
            ...headers,
            "Idempotency-Key": key,
            "X-Token-Generation": generation,
          },
        }), tokenDecoder(name, generation)),

    // One key covers the request and its automatic retry.
    reconcile: async (name: ApplicationName, key: OperationKey) =>
      (await requestWithRetryResult((signal) =>
        sdk.deploymentsReconcile({
          ...options,
          signal,
          path: { name },
          headers: { ...headers, "Idempotency-Key": key },
        }), readDeployment)).reply,

    deploy: async (
      name: ApplicationName,
      create: boolean,
      compatibilityDate: string,
      bytes: Uint8Array<ArrayBuffer>,
      key: OperationKey,
    ) =>
      (await requestWithRetryResult(
        (signal) =>
          sdk.deploymentsDeployApplication({
            ...options,
            signal,
            path: { name },
            query: registration(create),
            headers: {
              ...headers,
              "Idempotency-Key": key,
              "X-Compatibility-Date": compatibilityDate,
            },
            body: new Blob([bytes]),
          }),
        readDeployment,
      )).reply,

    deployWithToken: async (
      compatibilityDate: string,
      bytes: Uint8Array<ArrayBuffer>,
      key: OperationKey,
    ) =>
      (await requestWithRetryResult((signal) =>
        sdk.deploymentsDeployWithToken({
          ...options,
          signal,
          headers: {
            ...headers,
            "Idempotency-Key": key,
            "X-Compatibility-Date": compatibilityDate,
          },
          body: new Blob([bytes]),
        }), readDeployment)).reply,
  };
}

export type ControlClient = ReturnType<typeof controlClient>;
export { controlClient };
